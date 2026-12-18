"""
Zero-Cost SPM Paper 1 PDF Cropper + Skema Parser
Runs in GitHub Actions (or locally) to:
  1. Download Question PDF + Skema PDF from Telegram
  2. Parse Paper 1 (Kertas 1) answer key from Skema PDF (including combined K1+K2 PDFs) using Gemini API
  3. Detect & crop each question (1..40/50) using PyMuPDF into crisp PNGs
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

TELEGRAM_BOT_TOKEN = os.environ["TELEGRAM_BOT_TOKEN"]
STORAGE_CHANNEL_ID = os.environ["STORAGE_CHANNEL_ID"]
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


def tg_api(method: str, data=None, files=None):
    url = f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/{method}"
    resp = requests.post(url, data=data, files=files, timeout=60)
    resp.raise_for_status()
    out = resp.json()
    if not out.get("ok"):
        raise RuntimeError(f"Telegram {method} failed: {out}")
    return out["result"]


def download_telegram_file(file_id: str, dest: Path) -> Path:
    info = tg_api("getFile", data={"file_id": file_id})
    file_path = info["file_path"]
    url = f"https://api.telegram.org/file/bot{TELEGRAM_BOT_TOKEN}/{file_path}"
    resp = requests.get(url, timeout=120)
    resp.raise_for_status()
    dest.write_bytes(resp.content)
    return dest


def parse_skema_with_gemini(skema_pdf_path: Path) -> dict[int, dict]:
    client = genai.Client(api_key=GEMINI_API_KEY)
    uploaded = client.files.upload(file=str(skema_pdf_path))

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

    models_to_try = [
        "gemini-3.5-flash-lite",
        "gemini-3.1-flash-lite",
        "gemini-3.6-flash",
        "gemini-3-flash-preview",
    ]
    response = None
    last_err = None

    try:
        for model_name in models_to_try:
            for attempt in range(3):
                try:
                    response = client.models.generate_content(
                        model=model_name,
                        contents=[uploaded, prompt],
                        config=types.GenerateContentConfig(
                            response_mime_type="application/json",
                        ),
                    )
                    break
                except Exception as exc:
                    last_err = exc
                    msg = str(exc)
                    if "503" in msg or "UNAVAILABLE" in msg or "429" in msg:
                        time.sleep(5 * (attempt + 1))
                        continue
                    break
            if response is not None:
                break
        if response is None:
            raise last_err
    finally:
        try:
            client.files.delete(name=uploaded.name)
        except Exception:
            pass

    parsed = json.loads(response.text)
    answers = {}
    for item in parsed.get("answers", []):
        q_num = int(item["q_num"])
        opt = str(item["option"]).strip().upper()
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


def crop_questions_from_pdf(pdf_path: Path, expected_max_q: int = 40) -> dict[int, bytes]:
    """
    Finds ascending question numbers (1..expected_max_q) anchored near the left margin
    and crops each question's vertical region into a crisp PNG.
    """
    doc = fitz.open(pdf_path)
    markers = []  # list of (page_idx, y0, q_num)
    expected_next = 1

    for page_idx, page in enumerate(doc):
        page_w = page.rect.width
        page_h = page.rect.height
        # Ignore header/footer bands (top 5% and bottom 6%)
        top_cut = page_h * 0.05
        bot_cut = page_h * 0.94
        left_limit = page_w * 0.22  # Question numbers sit near the left margin

        words = page.get_text("words")
        # Sort top-to-bottom, left-to-right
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
    dpi = 200
    zoom = dpi / 72.0
    mat = fitz.Matrix(zoom, zoom)

    for idx, (p_idx, y_start, q_num) in enumerate(markers):
        page = doc[p_idx]
        page_h = page.rect.height
        page_w = page.rect.width
        footer_y = page_h * 0.93

        # Determine end y on this page
        if idx + 1 < len(markers) and markers[idx + 1][0] == p_idx:
            y_end = max(y_start + 30.0, markers[idx + 1][1] - 6.0)
        else:
            y_end = footer_y

        clip = fitz.Rect(0, y_start, page_w, min(y_end, page_h))
        pix = page.get_pixmap(matrix=mat, clip=clip, alpha=False)
        img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
        img = trim_whitespace(img, pad=18)

        buf = io.BytesIO()
        img.save(buf, format="PNG", optimize=True)
        cropped_pngs[q_num] = buf.getvalue()

    doc.close()
    return cropped_pngs


def upload_to_storage_channel(png_bytes: bytes, caption: str) -> str:
    res = tg_api(
        "sendPhoto",
        data={"chat_id": STORAGE_CHANNEL_ID, "caption": caption},
        files={"photo": ("question.png", png_bytes, "image/png")},
    )
    # Telegram returns multiple sizes; last entry is highest resolution
    return res["photo"][-1]["file_id"]


def d1_query(sql: str, params=None):
    url = (
        f"https://api.cloudflare.com/client/v4/accounts/{CF_ACCOUNT_ID}"
        f"/d1/database/{CF_D1_DATABASE_ID}/query"
    )
    resp = requests.post(
        url,
        headers={
            "Authorization": f"Bearer {CF_API_TOKEN}",
            "Content-Type": "application/json",
        },
        json={"sql": sql, "params": params or []},
        timeout=30,
    )
    resp.raise_for_status()
    data = resp.json()
    if not data.get("success"):
        raise RuntimeError(f"D1 query failed: {data}")
    return data["result"][0].get("results", [])


def notify_admin(text: str):
    if ADMIN_CHAT_ID:
        for cid in [c.strip() for c in ADMIN_CHAT_ID.split(",") if c.strip()]:
            tg_api("sendMessage", data={"chat_id": cid, "text": text})


def main():
    work = Path("tmp_paper")
    work.mkdir(exist_ok=True)

    try:
        q_pdf = download_telegram_file(QUESTION_FILE_ID, work / "questions.pdf")
        s_pdf = download_telegram_file(SKEMA_FILE_ID, work / "skema.pdf")

        answers = parse_skema_with_gemini(s_pdf)
        if not answers:
            raise RuntimeError("Could not extract any answers from the Skema PDF.")

        max_q = max(answers.keys())
        crops = crop_questions_from_pdf(q_pdf, expected_max_q=max_q)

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
        for q_num in sorted(answers.keys()):
            if q_num not in crops:
                missing_crops.append(q_num)
                continue

            caption = f"{SUBJECT} {YEAR} {STATE} - Q{q_num}"
            file_id = upload_to_storage_channel(crops[q_num], caption)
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
            time.sleep(0.4)  # Stay safely under Telegram channel flood limits

        msg = (
            f"Done! Imported {imported}/{len(answers)} questions for "
            f"{SUBJECT} {YEAR} ({STATE}) as DRAFT (Paper #{paper_id}).\n"
            f"Send /drafts to preview Q1 and publish."
        )
        if missing_crops:
            msg += f"\nNote: Could not auto-detect crops for Q{missing_crops}."
        notify_admin(msg)

    except Exception as exc:
        notify_admin(f"Failed to process {SUBJECT} {YEAR} ({STATE}): {exc}")
        raise


if __name__ == "__main__":
    main()