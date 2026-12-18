"""
Zero-Cost SPM Paper 1 PDF Cropper + Skema Parser
Runs in GitHub Actions (or locally) to:
  1. Download Question PDF + Skema PDF from Telegram
  2. Parse Paper 1 (Kertas 1) answer key from Skema PDF (including combined K1+K2 PDFs) using Gemini API
  3. Detect & crop each question (1..40/50):
       - Fast text-based cropping via PyMuPDF for digital PDFs
       - Automatic Gemini Vision bounding-box cropping for scanned / image-only PDFs
  4. Upload each PNG to your private Telegram Storage Channel to obtain permanent file_ids
  5. Save paper + questions into Cloudflare D1 as a 'draft' and notify admin(s) on Telegram
"""

import io
import json
import os
import re
import time
from pathlib import Path

import fitz  # PyMuPDF
import requests
from google import genai
from google.genai import types
from PIL import Image, ImageChops

BOT_KEY = os.environ.get("BOT_KEY", "master").strip().lower()
BOT_TOKEN_ENV_MAP = {
    "bio": "BIO_BOT_TOKEN",
    "phy": "PHY_BOT_TOKEN",
    "sej": "SEJ_BOT_TOKEN",
    "master": "TELEGRAM_BOT_TOKEN",
}
_token_env_name = BOT_TOKEN_ENV_MAP.get(BOT_KEY, "TELEGRAM_BOT_TOKEN")
TELEGRAM_BOT_TOKEN = os.environ.get(_token_env_name) or os.environ["TELEGRAM_BOT_TOKEN"]
STORAGE_CHANNEL_ID = os.environ["STORAGE_CHANNEL_ID"].strip()
GEMINI_API_KEY = os.environ["GEMINI_API_KEY"]
CF_ACCOUNT_ID = os.environ["CF_ACCOUNT_ID"]
CF_D1_DATABASE_ID = os.environ["CF_D1_DATABASE_ID"]
CF_API_TOKEN = os.environ["CF_API_TOKEN"]

SUBJECT = os.environ["SUBJECT"]
YEAR = int(os.environ["YEAR"])
STATE = os.environ["STATE"]
QUESTION_FILE_ID = os.environ["QUESTION_FILE_ID"]
SKEMA_FILE_ID = os.environ["SKEMA_FILE_ID"]
ADMIN_CHAT_ID = os.environ.get("ADMIN_CHAT_ID", "")

OPTION_TO_IDX = {"A": 0, "B": 1, "C": 2, "D": 3}
QUESTION_RE = re.compile(r"^\s*(\d{1,2})\s*[\.\)]?\s*$")
QUESTION_PREFIX_RE = re.compile(r"^\s*(\d{1,2})\s*[\.\)]\s+\S")

MODELS_TO_TRY = [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-3.6-flash",
    "gemini-3-flash-preview",
]


def tg_api(method: str, data=None, files=None, retries: int = 4):
    url = f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/{method}"
    last_err = None

    for attempt in range(retries):
        try:
            resp = requests.post(url, data=data, files=files, timeout=90)
        except requests.RequestException as exc:
            last_err = exc
            if attempt < retries - 1:
                time.sleep(2 * (attempt + 1))
                continue
            raise RuntimeError(f"Telegram {method} network error: {exc}")

        try:
            out = resp.json()
        except Exception:
            if resp.status_code >= 500 and attempt < retries - 1:
                time.sleep(2 * (attempt + 1))
                continue
            raise RuntimeError(f"Telegram {method} HTTP {resp.status_code}: {resp.text[:200]}")

        if resp.status_code == 429:
            retry_after = int(out.get("parameters", {}).get("retry_after", 5))
            time.sleep(min(retry_after + 1, 30))
            continue

        if resp.status_code >= 500 and attempt < retries - 1:
            time.sleep(2 * (attempt + 1))
            continue

        if not resp.ok or not out.get("ok"):
            desc = out.get("description", resp.text[:200])
            raise RuntimeError(f"Telegram {method} error ({resp.status_code}): {desc}")

        return out["result"]

    raise RuntimeError(f"Telegram {method} failed after {retries} tries: {last_err}")


def download_telegram_file(file_id: str, dest: Path, retries: int = 4) -> Path:
    info = tg_api("getFile", data={"file_id": file_id})
    file_path = info["file_path"]
    url = f"https://api.telegram.org/file/bot{TELEGRAM_BOT_TOKEN}/{file_path}"

    for attempt in range(retries):
        try:
            resp = requests.get(url, timeout=180)
            resp.raise_for_status()
            dest.write_bytes(resp.content)
            return dest
        except requests.RequestException as exc:
            if attempt < retries - 1:
                time.sleep(3 * (attempt + 1))
                continue
            raise RuntimeError(f"Failed downloading Telegram file: {exc}")


def call_gemini_json(client: genai.Client, contents: list):
    response = None
    last_err = None

    for model_name in MODELS_TO_TRY:
        for attempt in range(3):
            try:
                response = client.models.generate_content(
                    model=model_name,
                    contents=contents,
                    config=types.GenerateContentConfig(
                        response_mime_type="application/json",
                    ),
                )
                break
            except Exception as exc:
                last_err = exc
                msg = str(exc)
                if any(k in msg for k in ("503", "UNAVAILABLE", "429", "Connection", "reset", "timed out")):
                    time.sleep(5 * (attempt + 1))
                    continue
                break
        if response is not None:
            break

    if response is None:
        raise last_err
    return json.loads(response.text)


def upload_to_gemini_with_retry(client: genai.Client, path: Path, retries: int = 4):
    for attempt in range(retries):
        try:
            return client.files.upload(file=str(path))
        except Exception as exc:
            if attempt < retries - 1:
                time.sleep(3 * (attempt + 1))
                continue
            raise exc


def parse_skema_with_gemini(client: genai.Client, skema_pdf_path: Path) -> dict[int, dict]:
    uploaded = upload_to_gemini_with_retry(client, skema_pdf_path)

    prompt = (
        "Extract ONLY the SPM Paper 1 (Kertas 1) multiple-choice (A/B/C/D) answer key "
        "from this Skema PDF. If the PDF combines Kertas 1 and Kertas 2, completely ignore "
        "Kertas 2 / structured / essay answers.\n"
        "Return ONLY valid JSON with this exact structure:\n"
        '{"answers": [{"q_num": 1, "option": "A", "explanation": ""}]}\n'
        "Rules:\n"
        "- option must be one of A, B, C, or D (uppercase).\n"
        "- explanation is optional; if the skema includes a short reason/page ref, "
        "keep it under 160 characters, otherwise use an empty string.\n"
        "- Include every Paper 1 question number found in the answer key."
    )

    try:
        parsed = call_gemini_json(client, [uploaded, prompt])
    finally:
        try:
            client.files.delete(name=uploaded.name)
        except Exception:
            pass

    raw_answers = parsed if isinstance(parsed, list) else parsed.get("answers", [])
    answers = {}
    for item in raw_answers:
        if not isinstance(item, dict):
            continue
        try:
            q_num = int(item["q_num"])
            opt = str(item["option"]).strip().upper()
        except (KeyError, TypeError, ValueError):
            continue
        if opt in OPTION_TO_IDX:
            answers[q_num] = {
                "correct_option": OPTION_TO_IDX[opt],
                "explanation": str(item.get("explanation") or "").strip()[:200],
            }
    return answers


def trim_whitespace(img: Image.Image, pad: int = 16) -> Image.Image:
    bg = Image.new(img.mode, img.size, (255, 255, 255))
    diff = ImageChops.difference(img, bg)
    bbox = diff.getbbox()
    if not bbox:
        return img
    left = max(0, bbox[0] - pad)
    top = max(0, bbox[1] - pad)
    right = min(img.width, bbox[2] + pad)
    bottom = min(img.height, bbox[3] + pad)
    return img.crop((left, top, right, bottom))


def ensure_telegram_photo_ok(img: Image.Image) -> Image.Image:
    """Ensure image meets Telegram sendPhoto dimension and aspect-ratio limits."""
    w, h = img.size
    min_w = max(w, 120, int(h / 10))
    min_h = max(h, 80, int(w / 10))
    if min_w != w or min_h != h:
        canvas = Image.new("RGB", (min_w, min_h), (255, 255, 255))
        canvas.paste(img, ((min_w - w) // 2, (min_h - h) // 2))
        img = canvas
        w, h = img.size

    if w + h > 9000:
        scale = 9000.0 / (w + h)
        img = img.resize((max(1, int(w * scale)), max(1, int(h * scale))), Image.LANCZOS)
    return img


def stitch_vertical(images: list[Image.Image], gap: int = 12) -> Image.Image:
    if len(images) == 1:
        return images[0]
    max_w = max(im.width for im in images)
    total_h = sum(im.height for im in images) + gap * (len(images) - 1)
    canvas = Image.new("RGB", (max_w, total_h), (255, 255, 255))
    y = 0
    for im in images:
        canvas.paste(im, (0, y))
        y += im.height + gap
    return canvas


def crop_questions_text_mode(doc: fitz.Document, expected_max_q: int) -> dict[int, bytes]:
    """Fast cropping for digital PDFs that have an embedded text layer."""
    markers = []
    expected_next = 1

    for page_idx, page in enumerate(doc):
        page_w = page.rect.width
        page_h = page.rect.height
        top_cut = page_h * 0.05
        bot_cut = page_h * 0.94
        left_limit = page_w * 0.22

        words = page.get_text("words")
        words.sort(key=lambda w: (round(w[1], 1), w[0]))

        for x0, y0, x1, y1, text, *_ in words:
            if y0 < top_cut or y0 > bot_cut or x0 > left_limit:
                continue
            m = QUESTION_RE.match(text) or QUESTION_PREFIX_RE.match(text)
            if not m:
                continue
            num = int(m.group(1))
            if expected_next <= num <= min(expected_next + 2, expected_max_q):
                markers.append((page_idx, max(0.0, y0 - 8.0), num))
                expected_next = num + 1

    cropped_pngs: dict[int, bytes] = {}
    mat = fitz.Matrix(200 / 72.0, 200 / 72.0)

    for idx, (p_idx, y_start, q_num) in enumerate(markers):
        page = doc[p_idx]
        page_h = page.rect.height
        page_w = page.rect.width
        footer_y = page_h * 0.93

        if idx + 1 < len(markers) and markers[idx + 1][0] == p_idx:
            y_end = max(y_start + 30.0, markers[idx + 1][1] - 6.0)
        else:
            y_end = footer_y

        clip = fitz.Rect(0, y_start, page_w, min(y_end, page_h))
        pix = page.get_pixmap(matrix=mat, clip=clip, alpha=False)
        img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
        img = ensure_telegram_photo_ok(trim_whitespace(img, pad=18))

        buf = io.BytesIO()
        img.save(buf, format="PNG", optimize=True)
        cropped_pngs[q_num] = buf.getvalue()

    return cropped_pngs


def crop_questions_vision_mode(
    client: genai.Client, doc: fitz.Document, expected_max_q: int
) -> dict[int, bytes]:
    """
    Gemini Vision fallback for scanned / image-only PDFs.
    Sends pages in batches of 4 and asks for 0..1000 bounding boxes per question.
    """
    low_mat = fitz.Matrix(110 / 72.0, 110 / 72.0)
    high_mat = fitz.Matrix(200 / 72.0, 200 / 72.0)
    batch_size = 4

    boxes_by_q: dict[int, list[tuple[int, list[int]]]] = {}

    for start in range(0, len(doc), batch_size):
        end = min(start + batch_size, len(doc))
        contents = []
        for p_idx in range(start, end):
            pix = doc[p_idx].get_pixmap(matrix=low_mat, alpha=False)
            im = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
            buf = io.BytesIO()
            im.save(buf, format="JPEG", quality=80)
            contents.append(f"PAGE {p_idx + 1}:")
            contents.append(types.Part.from_bytes(data=buf.getvalue(), mime_type="image/jpeg"))

        prompt = (
            f"Locate every SPM Paper 1 multiple-choice question (numbered 1 to {expected_max_q}) "
            "visible in the pages above. Skip cover pages, instructions, or blank pages.\n"
            "For each question (including its diagram, table, bilingual text, and options A B C D), "
            "return its bounding box in 0..1000 normalized coordinates.\n"
            "Return ONLY valid JSON:\n"
            '{"items": [{"q_num": 1, "page": 2, "ymin": 100, "xmin": 30, "ymax": 480, "xmax": 970}]}\n'
            "Rules:\n"
            "- page must match the exact PAGE number label shown before each image.\n"
            "- Include generous margin around diagrams and options A/B/C/D so nothing is cut off.\n"
            "- If a single question continues onto the next page, output a second item with the same q_num on that next page."
        )
        contents.append(prompt)

        parsed = call_gemini_json(client, contents)
        raw_items = parsed if isinstance(parsed, list) else parsed.get("items", [])
        for item in raw_items:
            if not isinstance(item, dict):
                continue
            try:
                q_num = int(item["q_num"])
                page_num = int(item["page"])
                ymin = max(0, min(1000, int(item["ymin"])))
                xmin = max(0, min(1000, int(item["xmin"])))
                ymax = max(0, min(1000, int(item["ymax"])))
                xmax = max(0, min(1000, int(item["xmax"])))
            except (KeyError, TypeError, ValueError):
                continue

            if not (1 <= q_num <= expected_max_q):
                continue
            if not (start + 1 <= page_num <= end):
                continue
            if ymax <= ymin + 15 or xmax <= xmin + 30:
                continue

            boxes_by_q.setdefault(q_num, []).append((page_num - 1, [ymin, xmin, ymax, xmax]))

        if end < len(doc):
            time.sleep(2.0)

    page_cache: dict[int, Image.Image] = {}
    cropped_pngs: dict[int, bytes] = {}

    for q_num, parts in sorted(boxes_by_q.items()):
        part_imgs = []
        for p_idx, (ymin, xmin, ymax, xmax) in sorted(parts, key=lambda x: (x[0], x[1][0])):
            if p_idx not in page_cache:
                pix = doc[p_idx].get_pixmap(matrix=high_mat, alpha=False)
                page_cache[p_idx] = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
            full_img = page_cache[p_idx]
            w, h = full_img.size
            pad = 14
            left = max(0, int(xmin / 1000.0 * w) - pad)
            top = max(0, int(ymin / 1000.0 * h) - pad)
            right = min(w, int(xmax / 1000.0 * w) + pad)
            bottom = min(h, int(ymax / 1000.0 * h) + pad)
            crop = trim_whitespace(full_img.crop((left, top, right, bottom)), pad=16)
            part_imgs.append(crop)

        if part_imgs:
            final_img = ensure_telegram_photo_ok(stitch_vertical(part_imgs))
            buf = io.BytesIO()
            final_img.save(buf, format="PNG", optimize=True)
            cropped_pngs[q_num] = buf.getvalue()

    return cropped_pngs


def crop_questions_from_pdf(
    client: genai.Client, pdf_path: Path, expected_max_q: int = 40
) -> dict[int, bytes]:
    doc = fitz.open(pdf_path)
    try:
        crops = crop_questions_text_mode(doc, expected_max_q)
        if len(crops) < max(5, expected_max_q // 2):
            vision_crops = crop_questions_vision_mode(client, doc, expected_max_q)
            if len(vision_crops) > len(crops):
                crops = vision_crops
        return crops
    finally:
        doc.close()


def upload_to_storage_channel(png_bytes: bytes, caption: str) -> str:
    res = tg_api(
        "sendPhoto",
        data={"chat_id": STORAGE_CHANNEL_ID, "caption": caption},
        files={"photo": ("question.png", png_bytes, "image/png")},
    )
    return res["photo"][-1]["file_id"]


def d1_query(sql: str, params=None, retries: int = 4):
    url = (
        f"https://api.cloudflare.com/client/v4/accounts/{CF_ACCOUNT_ID}"
        f"/d1/database/{CF_D1_DATABASE_ID}/query"
    )
    for attempt in range(retries):
        try:
            resp = requests.post(
                url,
                headers={
                    "Authorization": f"Bearer {CF_API_TOKEN}",
                    "Content-Type": "application/json",
                },
                json={"sql": sql, "params": params or []},
                timeout=30,
            )
            if resp.status_code >= 500 and attempt < retries - 1:
                time.sleep(2 * (attempt + 1))
                continue
            resp.raise_for_status()
            data = resp.json()
            if not data.get("success"):
                raise RuntimeError(f"D1 query failed: {data}")
            return data["result"][0].get("results", [])
        except requests.RequestException as exc:
            if attempt < retries - 1:
                time.sleep(2 * (attempt + 1))
                continue
            raise RuntimeError(f"D1 network error: {exc}")


def notify_admin(text: str):
    if ADMIN_CHAT_ID:
        for cid in [c.strip() for c in ADMIN_CHAT_ID.split(",") if c.strip()]:
            try:
                tg_api("sendMessage", data={"chat_id": cid, "text": text})
            except Exception:
                pass


def main():
    work = Path("tmp_paper")
    work.mkdir(exist_ok=True)
    client = genai.Client(api_key=GEMINI_API_KEY)

    try:
        q_pdf = download_telegram_file(QUESTION_FILE_ID, work / "questions.pdf")
        s_pdf = download_telegram_file(SKEMA_FILE_ID, work / "skema.pdf")

        answers = parse_skema_with_gemini(client, s_pdf)
        if not answers:
            raise RuntimeError("Could not extract any answers from the Skema PDF.")

        max_q = max(answers.keys())
        crops = crop_questions_from_pdf(client, q_pdf, expected_max_q=max_q)

        # Upsert paper row as draft
        d1_query(
            """
            INSERT INTO papers (subject, year, state, status)
            VALUES (?, ?, ?, 'draft')
            ON CONFLICT(subject, year, state) DO UPDATE SET status = 'draft'
            """,
            [SUBJECT, YEAR, STATE],
        )
        rows = d1_query(
            "SELECT id FROM papers WHERE subject = ? AND year = ? AND state = ?",
            [SUBJECT, YEAR, STATE],
        )
        paper_id = rows[0]["id"]

        imported = 0
        missing_crops = []
        failed_uploads = []

        for q_num in sorted(answers.keys()):
            if q_num not in crops:
                missing_crops.append(q_num)
                continue

            caption = f"{SUBJECT} {YEAR} {STATE} - Q{q_num}"
            try:
                file_id = upload_to_storage_channel(crops[q_num], caption)
            except Exception as exc:
                failed_uploads.append(f"Q{q_num} ({exc})")
                continue

            ans = answers[q_num]
            d1_query(
                """
                INSERT INTO questions (paper_id, q_num, file_id, correct_option, explanation)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(paper_id, q_num) DO UPDATE SET
                  file_id = excluded.file_id,
                  correct_option = excluded.correct_option,
                  explanation = excluded.explanation
                """,
                [paper_id, q_num, file_id, ans["correct_option"], ans["explanation"]],
            )
            imported += 1
            time.sleep(0.7)

        msg = (
            f"Done! Imported {imported}/{len(answers)} questions for "
            f"{SUBJECT} {YEAR} ({STATE}) as DRAFT (Paper #{paper_id}).\n"
            f"Send /drafts to preview Q1 and publish."
        )
        if missing_crops:
            msg += f"\nMissing crops: Q{missing_crops}."
        if failed_uploads:
            msg += f"\nUpload errors: {'; '.join(failed_uploads[:5])}"
        notify_admin(msg)

    except Exception as exc:
        notify_admin(f"Failed to process {SUBJECT} {YEAR} ({STATE}): {exc}")
        raise


if __name__ == "__main__":
    main()