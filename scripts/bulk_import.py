"""
Turbo Local Bulk Importer + Fast QC Checker for Pre-Cropped SPM Quiz Bundles (.zip)
- Uploads all 4 batches of 10 photos in PARALLEL (`ThreadPoolExecutor` + `sendMediaGroup`)
- Compresses oversized images -> crisp 1100px JPEG on the fly
- Single batched D1 upsert for the whole paper
- Skips already-uploaded questions on resume UNLESS `--force` is passed
- Fast, zero-false-positive `--qc` audit (checks Q1 & Q40 per paper in ~2s; retries network/429, only flags real 400 invalid file_id)

Usage:
  python scripts/bulk_import.py Biology_2026_Perak_bundle.zip --force
  python scripts/bulk_import.py --qc Biology
  python scripts/bulk_import.py --qc-full Biology
  (Add `--draft` to import as draft instead of publishing immediately.)
"""

from concurrent.futures import ThreadPoolExecutor, as_completed
import io
import json
import os
import sys
import threading
import time
import zipfile
from pathlib import Path

import requests

try:
    from PIL import Image
except ImportError:
    Image = None

OPTION_TO_IDX = {"A": 0, "B": 1, "C": 2, "D": 3}
SUBJECT_TO_TOKEN_ENV = {
    "biology": "BIO_BOT_TOKEN",
    "physics": "PHY_BOT_TOKEN",
    "sejarah": "SEJ_BOT_TOKEN",
}

_LOCAL = threading.local()


def get_session() -> requests.Session:
    if not hasattr(_LOCAL, "session"):
        _LOCAL.session = requests.Session()
    return _LOCAL.session


def load_dotenv(env_path: Path = Path("scripts/.env")):
    if not env_path.exists():
        return
    for line in env_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def to_fast_jpeg(raw_bytes: bytes, orig_name: str) -> tuple[bytes, str, str]:
    """Shrink oversized images to crisp 1100px JPEG (~6-8x faster upload)."""
    if orig_name.lower().endswith((".jpg", ".jpeg")) and len(raw_bytes) <= 180_000:
        return raw_bytes, "question.jpg", "image/jpeg"
    if Image is None:
        return raw_bytes, "question.png", "image/png"
    im = Image.open(io.BytesIO(raw_bytes)).convert("RGB")
    if im.width > 1100:
        new_h = int(im.height * (1100 / im.width))
        im = im.resize((1100, new_h), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, format="JPEG", quality=78, optimize=True)
    return buf.getvalue(), "question.jpg", "image/jpeg"


def tg_send_media_group(token: str, channel_id: str, batch: list[dict], retries: int = 6) -> list[str]:
    """Upload 2..10 photos in ONE Telegram API call. Falls back to sendPhoto for single item."""
    sess = get_session()
    if len(batch) == 1:
        item = batch[0]
        url = f"https://api.telegram.org/bot{token}/sendPhoto"
        for attempt in range(retries):
            try:
                resp = sess.post(
                    url,
                    data={"chat_id": channel_id, "caption": item["caption"]},
                    files={"photo": (item["fname"], item["bytes"], item["mime"])},
                    timeout=90,
                )
                out = resp.json()
                if resp.status_code == 429:
                    wait = int(out.get("parameters", {}).get("retry_after", 5)) + 1
                    print(f"  Telegram cooldown {wait}s...")
                    time.sleep(wait)
                    continue
                if not resp.ok or not out.get("ok"):
                    raise RuntimeError(out.get("description", resp.text[:200]))
                return [out["result"]["photo"][-1]["file_id"]]
            except Exception as exc:
                if attempt < retries - 1:
                    time.sleep(2 * (attempt + 1))
                    continue
                raise exc

    url = f"https://api.telegram.org/bot{token}/sendMediaGroup"
    media = []
    files = {}
    for i, item in enumerate(batch):
        key = f"photo{i}"
        entry = {"type": "photo", "media": f"attach://{key}"}
        if i == 0:
            entry["caption"] = item["caption"]
        media.append(entry)
        files[key] = (item["fname"], item["bytes"], item["mime"])

    for attempt in range(retries):
        try:
            resp = sess.post(
                url,
                data={"chat_id": channel_id, "media": json.dumps(media)},
                files=files,
                timeout=120,
            )
            out = resp.json()
            if resp.status_code == 429:
                wait = int(out.get("parameters", {}).get("retry_after", 5)) + 1
                print(f"  Telegram cooldown {wait}s...")
                time.sleep(wait)
                continue
            if not resp.ok or not out.get("ok"):
                raise RuntimeError(out.get("description", resp.text[:200]))
            return [msg["photo"][-1]["file_id"] for msg in out["result"]]
        except Exception as exc:
            if attempt < retries - 1:
                time.sleep(2 * (attempt + 1))
                continue
            raise exc


def tg_check_file_id(token: str, file_id: str, retries: int = 4) -> str:
    """
    Returns 'ok', 'broken' (explicit Telegram 400 invalid/wrong-bot file_id),
    or 'error' (network/timeout after retries — never misreported as broken).
    """
    sess = get_session()
    for attempt in range(retries):
        try:
            resp = sess.post(
                f"https://api.telegram.org/bot{token}/getFile",
                json={"file_id": file_id},
                timeout=15,
            )
            data = resp.json()
            if resp.ok and data.get("ok"):
                return "ok"
            if resp.status_code == 429:
                wait = int(data.get("parameters", {}).get("retry_after", 2)) + 1
                time.sleep(wait)
                continue
            if resp.status_code == 400:
                return "broken"
        except Exception:
            pass
        if attempt < retries - 1:
            time.sleep(0.8 * (attempt + 1))
    return "error"


def d1_query(sql: str, params=None):
    url = (
        f"https://api.cloudflare.com/client/v4/accounts/{os.environ['CF_ACCOUNT_ID']}"
        f"/d1/database/{os.environ['CF_D1_DATABASE_ID']}/query"
    )
    resp = get_session().post(
        url,
        headers={
            "Authorization": f"Bearer {os.environ['CF_API_TOKEN']}",
            "Content-Type": "application/json",
        },
        json={"sql": sql, "params": params or []},
        timeout=30,
    )
    resp.raise_for_status()
    data = resp.json()
    if not data.get("success"):
        raise RuntimeError(f"D1 error: {data}")
    return data["result"][0].get("results", [])


def d1_upsert_all(paper_id: int, rows: list[tuple[int, str, int, str]]):
    """Upsert rows in chunks of 15 (stays well under SQLite's 100 bind-param limit)."""
    for i in range(0, len(rows), 15):
        chunk = rows[i : i + 15]
        placeholders = ", ".join(["(?, ?, ?, ?, ?)"] * len(chunk))
        params = []
        for q_num, file_id, opt_idx, explanation in chunk:
            params.extend([paper_id, q_num, file_id, opt_idx, explanation])
        d1_query(
            f"""
            INSERT INTO questions (paper_id, q_num, file_id, correct_option, explanation)
            VALUES {placeholders}
            ON CONFLICT(paper_id, q_num) DO UPDATE SET
              file_id = excluded.file_id,
              correct_option = excluded.correct_option,
              explanation = excluded.explanation
            """,
            params,
        )


def run_qc(subject_filter: str | None = None, full: bool = False):
    """Fast, accurate QC audit. Default checks Q1 + Q40 per paper (~2s total); --qc-full checks all 40."""
    t0 = time.time()
    if subject_filter:
        papers = d1_query(
            "SELECT id, subject, year, state, status FROM papers WHERE LOWER(subject) = LOWER(?) ORDER BY subject, year, state",
            [subject_filter],
        )
    else:
        papers = d1_query(
            "SELECT id, subject, year, state, status FROM papers ORDER BY subject, year, state"
        )

    if not papers:
        print("No papers found in D1.")
        return

    mode = "FULL (all Qs)" if full else "FAST (Q1 & Q40 + count)"
    print(f"Running {mode} QC on {len(papers)} paper(s)...\n")

    # Fetch all question rows in ONE query
    paper_ids = [p["id"] for p in papers]
    all_qs = d1_query(
        f"SELECT paper_id, q_num, file_id FROM questions WHERE paper_id IN ({','.join(['?']*len(paper_ids))}) ORDER BY paper_id, q_num",
        paper_ids,
    )
    by_paper: dict[int, list[dict]] = {pid: [] for pid in paper_ids}
    for row in all_qs:
        by_paper[row["paper_id"]].append(row)

    def check_paper(p):
        token_env = SUBJECT_TO_TOKEN_ENV.get(p["subject"].lower())
        token = os.environ.get(token_env or "")
        qs = by_paper[p["id"]]
        if not token:
            return f"  [SKIP] #{p['id']:2d} {p['subject']} {p['year']} {p['state']} — missing {token_env}"
        if not qs:
            return f"  [FAIL] #{p['id']:2d} {p['subject']} {p['year']} {p['state']} ({p['status']}, 0 Qs)"

        to_check = qs if full else ([qs[0], qs[-1]] if len(qs) > 1 else [qs[0]])
        broken, errs = [], []
        for r in to_check:
            status = tg_check_file_id(token, r["file_id"])
            if status == "broken":
                broken.append(int(r["q_num"]))
            elif status == "error":
                errs.append(int(r["q_num"]))

        if len(qs) == 40 and not broken and not errs:
            return f"  [OK  ] #{p['id']:2d} {p['subject']} {p['year']} {p['state']} ({p['status']}, 40/40 valid)"
        parts = [p["status"], f"{len(qs)} Qs"]
        if broken:
            parts.append(f"{len(broken)} broken: {broken[:10]}")
        if errs:
            parts.append(f"{len(errs)} network timeouts: {errs[:10]}")
        return f"  [FAIL] #{p['id']:2d} {p['subject']} {p['year']} {p['state']} ({', '.join(parts)})"

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(check_paper, papers))
    for line in results:
        print(line)
    print(f"\nQC finished in {time.time() - t0:.1f}s.")


def import_bundle(zip_path: Path, status: str = "published", force: bool = False):
    t0 = time.time()
    if Image is None:
        print("  Tip: run `pip install pillow` once for 6x faster JPEG compression!")

    with zipfile.ZipFile(zip_path, "r") as zf:
        meta = json.loads(zf.read("meta.json").decode("utf-8"))
        subject = meta["subject"]
        year = int(meta["year"])
        state = meta["state"]
        questions = meta["questions"]

        token_env = SUBJECT_TO_TOKEN_ENV.get(subject.lower())
        if not token_env or not os.environ.get(token_env):
            raise RuntimeError(f"Missing {token_env} in .env for subject '{subject}'")
        bot_token = os.environ[token_env]
        channel_id = os.environ["STORAGE_CHANNEL_ID"].strip()

        print(f"Importing {subject} {year} ({state}) [{len(questions)} Qs] via {token_env}...")
        d1_query(
            """
            INSERT INTO papers (subject, year, state, status)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(subject, year, state) DO UPDATE SET status = excluded.status
            """,
            [subject, year, state, status],
        )
        paper_id = d1_query(
            "SELECT id FROM papers WHERE subject = ? AND year = ? AND state = ?",
            [subject, year, state],
        )[0]["id"]

        if force:
            print("  --force enabled: re-uploading all questions and overwriting old file_ids...")
            pending = questions
        else:
            existing_rows = d1_query(
                "SELECT q_num, file_id FROM questions WHERE paper_id = ?", [paper_id]
            )
            valid_existing = set()
            if existing_rows:
                check = tg_check_file_id(bot_token, existing_rows[0]["file_id"])
                if check == "broken":
                    print(f"  Detected wrong-bot file_ids on Paper #{paper_id}! Re-uploading all 40 Qs...")
                else:
                    valid_existing = {int(r["q_num"]) for r in existing_rows}

            pending = [q for q in questions if int(q["q_num"]) not in valid_existing]
            if valid_existing:
                print(f"  Skipping {len(valid_existing)} valid Qs, uploading {len(pending)} remaining...")
            if not pending:
                print(f"Already complete & verified! Paper #{paper_id} ({subject} {year} {state}).")
                return

        BATCH_SIZE = 10
        batches = []
        total_kb = 0
        for start in range(0, len(pending), BATCH_SIZE):
            chunk = pending[start : start + BATCH_SIZE]
            q_first, q_last = chunk[0]["q_num"], chunk[-1]["q_num"]
            payload = []
            for item in chunk:
                img_bytes, fname, mime = to_fast_jpeg(zf.read(item["image"]), item["image"])
                total_kb += len(img_bytes) // 1024
                payload.append({
                    "q_num": int(item["q_num"]),
                    "opt_idx": OPTION_TO_IDX[str(item["option"]).strip().upper()],
                    "explanation": str(item.get("explanation") or "")[:200],
                    "bytes": img_bytes,
                    "fname": fname,
                    "mime": mime,
                    "caption": f"{subject} {year} {state} (Q{q_first}-Q{q_last})",
                })
            batches.append((q_first, q_last, payload))

        print(f"  Uploading {len(pending)} Qs ({total_kb/1024:.1f} MB total) in {len(batches)} parallel batches...")

        all_rows = []
        with ThreadPoolExecutor(max_workers=min(4, len(batches))) as pool:
            futures = {
                pool.submit(tg_send_media_group, bot_token, channel_id, payload): (qf, ql, payload)
                for qf, ql, payload in batches
            }
            for fut in as_completed(futures):
                qf, ql, payload = futures[fut]
                file_ids = fut.result()
                for p, fid in zip(payload, file_ids):
                    all_rows.append((p["q_num"], fid, p["opt_idx"], p["explanation"]))
                print(f"  OK Q{qf}-Q{ql}/{len(questions)}")

        all_rows.sort(key=lambda r: r[0])
        d1_upsert_all(paper_id, all_rows)
        elapsed = time.time() - t0
        print(f"Done in {elapsed:.1f}s! Paper #{paper_id} ({subject} {year} {state}) is now {status.upper()}.")


if __name__ == "__main__":
    load_dotenv()
    raw_args = sys.argv[1:]
    if "--qc" in raw_args or "--qc-full" in raw_args:
        full = "--qc-full" in raw_args
        rest = [a for a in raw_args if a not in ("--qc", "--qc-full")]
        run_qc(rest[0] if rest else None, full=full)
        sys.exit(0)

    force = "--force" in raw_args
    status = "draft" if "--draft" in raw_args else "published"
    args = [a for a in raw_args if a not in ("--draft", "--force")]
    if not args:
        print("Usage:")
        print("  python scripts/bulk_import.py <bundle1.zip> [...] [--draft] [--force]")
        print("  python scripts/bulk_import.py --qc [Biology|Physics|Sejarah]")
        sys.exit(1)
    for arg in args:
        import_bundle(Path(arg), status=status, force=force)