# coldmailer dashboard

A local control panel for the bot's Google Sheet. It never sends email.

- **Overview:** sends, replies, queue and recent activity
- **Contacts:** search and filter, add a contact, mark one as skip or replied
- **Settings:** sending limits, bot status and template previews (read-only)

## Run it
You need Node.js 20.12 or newer.

```sh
cd web
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000. It starts with fake data.

## Use your own sheet
Set up the bot first (see the main README) and run it once, so the sheet has all its columns. Then set this in `web/.env.local` and restart:

```sh
USE_MOCK_DATA=false
```

The dashboard reads the sheet ID, tab, key file and limits from the bot's `.env`.

There is no login, so run it only on your own computer. Don't deploy it.
