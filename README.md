# SPM Paper 1 Quiz Bot (RM0 Serverless Starter Kit)

Runs 24/7 for free with no hosting server and no credit card:
- **Cloudflare Workers + D1**: Serves the Telegram bot & Subject -> Year -> State menus
- **Private Telegram Channel**: Free unlimited image storage (`file_id`)
- **GitHub Actions + PyMuPDF + Gemini API**: Auto-crops uploaded Trial PDFs and parses Skema PDFs

## Quick Command Reference

### 1. Install & Log In to Cloudflare
```bash
npm install
npx wrangler login
```

### 2. Create & Initialize Cloudflare D1 Database
```bash
npx wrangler d1 create spm-quiz-db
```
Copy the printed `database_id` into `wrangler.toml`, and put your GitHub `username/repo` in `GITHUB_REPO`. Then create the tables:
```bash
npm run db:init
```

### 3. Add Cloudflare Worker Secrets
```bash
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
npx wrangler secret put ADMIN_USER_ID
npx wrangler secret put GITHUB_TOKEN
```

### 4. Deploy the Bot
```bash
npm run deploy
```
Copy your deployed Worker URL (e.g., `https://spm-quiz-bot.<your-subdomain>.workers.dev`).

### 5. Connect Telegram Webhook
Replace `<BOT_TOKEN>`, `<WORKER_URL>`, and `<WEBHOOK_SECRET>` and open or curl:
```bash
curl -X POST "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{"url": "<WORKER_URL>", "secret_token": "<WEBHOOK_SECRET>"}'
```

### 6. Add GitHub Repository Secrets
In your GitHub repo -> **Settings -> Secrets and variables -> Actions -> New repository secret**, add:
- `TELEGRAM_BOT_TOKEN`
- `STORAGE_CHANNEL_ID` (starts with `-100...`)
- `GEMINI_API_KEY` (from Google AI Studio)
- `CF_ACCOUNT_ID` (from Cloudflare Dashboard URL)
- `CF_D1_DATABASE_ID` (same ID in `wrangler.toml`)
- `CF_API_TOKEN` (Cloudflare API Token with **Account -> D1 -> Edit**)
- `ADMIN_USER_ID` (your Telegram numeric ID from `/myid`)

### 7. Upload Your First Trial Paper!
1. Message your bot: `/add Biology 2025 Perak`
2. Send the Question Paper PDF (under 20 MB)
3. Send the Skema PDF
4. Wait ~1 minute for the bot to reply, then send `/drafts` to preview & publish!
