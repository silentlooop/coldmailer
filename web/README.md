# coldmailer dashboard

A local control panel for the bot's Google Sheet. No login. [Demo with sample data](https://coldmailer-flame.vercel.app).

- **Overview:** sends, replies, queue and recent activity
- **Contacts:** search and filter, add a contact, mark one as skip or replied, send pending emails
- **Settings:** switch between test and working mode, edit limits, preview templates

## Run it
You need Node.js 20.12 or newer.

```sh
cd web
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000. It starts with fake data.

After that, you can double-click `Coldmailer.command` in the main folder instead.

## Use your own sheet
Set up the bot first (see the main README) and run it once, so the sheet has all its columns. Then set this in `web/.env.local` and restart:

```sh
USE_MOCK_DATA=false
```

The dashboard reads the sheet ID, tab, key file and limits from the bot's `.env`, and the Settings
page saves changes back to it. Login details are never shown or changed there.

Test mode uses the sheet's `test` tab and working mode uses `outreach`. Switching mode changes both.

## Sending
**Send pending** on the Contacts page runs `python run.py send`. The bot keeps its usual limits:
weekdays 09:30–18:00 IST, a few minutes between emails, and `DAILY_LIMIT` a day. Keep your Mac
awake until it finishes.

There is no login, so only run it with your real sheet on your own computer.

## Deploy a demo to Vercel
Import the repo in Vercel and set **Root Directory** to `web`. Every push to `main` then deploys.
The deployed copy always shows sample data: it can't read your sheet, save settings or send email.
