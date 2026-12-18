"""
Fast Local Bulk Importer for Pre-Cropped SPM Quiz Bundles (.zip)
Uploads pre-cropped PNGs directly using the matching Subject Bot token -> Cloudflare D1.
Zero Gemini calls, zero GitHub Actions wait (~25 seconds per 40-question paper).

Usage:
  1. Create a local `.env` file (gitignored) in the repo root with:
       BIO_BOT_TOKEN=...
       PHY_BOT_TOKEN=...
       SEJ_BOT_TOKEN=...
       STORAGE_CHANNEL_ID=-100...
       CF_ACCOUNT_ID=...
       CF_D1_DATABASE_ID=...
       CF_API_TOKEN=...
  2. Run:
       python scripts/bulk_import.py path/to/Biology_2026_Perak_bundle.zip
     (Add `--draft` to import as draft instead of publishing immediately.)
"""

import json
import os
import sys
import time
import zipfile
from pathlib import Path

import requests

OPTION_TO_IDX = {"A": 0, "B": 1, "C": 2, "D": 3}
SUBJECT_TO_TOKEN_ENV = {
    "biology": "BIO_BOT_TOKEN",
    "physics": "PHY_BOT_TOKEN",
    "sejarah": "SEJ_BOT_TOKEN",
}


def load_dotenv(env_path: Path = Path(".env")):
    if not env_path.exists():
        return
    for line in env_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def tg_send_photo(token: str, channel_id: str, png_bytes: bytes, caption: str, retries: int = 4) -> str:
    url = f"https://api.telegram.org/bot{token}/sendPhoto"
    for attempt in range(retries):
        try:
            resp = requests.post(
                url,
                data={"chat_id": channel_id, "caption": caption},
                files={"photo": ("question.png", png_bytes, "image/png")},
                timeout=90,
            )
            out = resp.json()
            if resp.status_code == 429:
                wait = int(out.get("parameters", {}).get("retry_after", 5)) + 1
                print(f"  Rate limited, waiting {wait}s...")
                time.sleep(wait)
                continue
            if not resp.ok or not out.get("ok"):
                raise RuntimeError(out.get("description", resp.text[:200]))
            return out["result"]["photo"][-1]["file_id"]
        except Exception as exc:
            if attempt < retries - 1:
                time.sleep(2 * (attempt + 1))
                continue
            raise exc


def d1_query(sql: str, params=None):
    url = (
        f"https://api.cloudflare.com/client/v4/accounts/{os.environ['CF_ACCOUNT_ID']}"
        f"/d1/database/{os.environ['CF_D1_DATABASE_ID']}/query"
    )
    resp = requests.post(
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


def import_bundle(zip_path: Path, status: str = "published"):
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

        for item in questions:
            q_num = int(item["q_num"])
            opt_idx = OPTION_TO_IDX[str(item["option"]).strip().upper()]
            explanation = str(item.get("explanation") or "")[:200]
            png_bytes = zf.read(item["image"])

            file_id = tg_send_photo(
                bot_token,
                channel_id,
                png_bytes,
                f"{subject} {year} {state} - Q{q_num}",
            )
            d1_query(
                """
                INSERT INTO questions (paper_id, q_num, file_id, correct_option, explanation)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(paper_id, q_num) DO UPDATE SET
                  file_id = excluded.file_id,
                  correct_option = excluded.correct_option,
                  explanation = excluded.explanation
                """,
                [paper_id, q_num, file_id, opt_idx, explanation],
            )
            print(f"  OK Q{q_num}/{len(questions)}")
            time.sleep(0.6)

        print(f"Done! Paper #{paper_id} ({subject} {year} {state}) is now {status.upper()}.")


if __name__ == "__main__":
    load_dotenv()
    args = [a for a in sys.argv[1:] if a != "--draft"]
    status = "draft" if "--draft" in sys.argv[1:] else "published"
    if not args:
        print("Usage: python scripts/bulk_import.py <bundle1.zip> [bundle2.zip ...] [--draft]")
        sys.exit(1)
    for arg in args:
        import_bundle(Path(arg), status=status)
