# coldmailer
Sends your cold emails from your IITB account and follows up twice if nobody replies. Your Google Sheet shows what happened to each contact. Once someone replies, the bot stops emailing them and you take over.

It has two parts:
- **The bot** (this folder, Python) sends the emails.
- **The dashboard** ([web/](web/README.md)) shows contacts and replies in your browser. [Demo with sample data](https://coldmailer-flame.vercel.app).

## 1. Install
You need Python 3.10 or newer from [python.org](https://www.python.org/downloads/) or Homebrew. Don't use Apple's `/usr/bin/python3`; it can't connect to IITB. On a Mac, keep this folder out of Desktop, Documents and Downloads, or automatic runs may be blocked.

Open a terminal in this folder and run:
```sh
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

Copy your resume here as `resume.pdf`. In every new terminal, run `source .venv/bin/activate` again first.

## 2. Set up the Google Sheet
1. Make a Google Sheet with `name`, `email` and `company` in row 1. The bot adds its own columns.
2. At [console.cloud.google.com](https://console.cloud.google.com), create a project. Search for **Google Sheets API** and click **Enable**.
3. Go to **APIs & Services → Credentials → Create credentials → Service account**. Give it any name.
4. Open the service account, then **Keys → Add key → Create new key → JSON**. Save the file here as `service_account.json`.
5. Copy the service account's email address. In your sheet, click **Share** and add it as an **Editor**.

## 3. Fill in `.env`
- `LDAP_ID`, `ACCESS_TOKEN`: your IITB login. Leave `@iitb.ac.in` off the ID.
- `SENDER_NAME`: your name, as people will see it.
- `SPREADSHEET_ID`, `SHEET_TAB`: the long ID in the sheet's web address, and the tab's name.
- `TEST_RECIPIENT`: if set, every email goes to this address instead of the real contact.
- `DAILY_LIMIT`: most emails per day, follow-ups included. Start at 15 and raise it slowly.

Leave the rest as it is for now. `.env.example` explains every setting.

## 4. Write an email
Make one file per company. For "Acme Labs", run `cp templates/example-company.txt templates/acme-labs.txt` and edit the copy. Line 1 is `SUBJECT: ...` and the rest is the email. You can use `{name}` (first name), `{full_name}` and `{company}`.

Also edit the two follow-ups, `templates/_followup_1.txt` and `templates/_followup_2.txt`. They have no SUBJECT line.

Git ignores your company templates, `.env`, keys, resume and logs, so they stay private.

## 5. Test with your own Gmail
Emails only go out Monday to Friday, 09:30–18:00 IST, so test then.

1. Add a separate tab called `test` with the same three headings. Add one row: your name, `test@example.com`, `Example Company`.
2. In `.env`, set `SHEET_TAB=test`, `TEST_RECIPIENT=` your Gmail address, `FOLLOWUP_1_DAYS=0` and `FOLLOWUP_2_DAYS=0`.
3. Run `python run.py preview 2` to see the email, then `python run.py tick` to send it. It arrives in Gmail, and the sheet says `sent`.
4. Wait 2 minutes and run `python run.py tick` again. The follow-up arrives, and the sheet says `followup_1`.
5. Reply from Gmail. Once the reply is in your IITB inbox, run `python run.py check`. The sheet says `replied`.
6. Wait 5 minutes and run `python run.py tick` once more. It prints `nothing to send`, and no second follow-up arrives.
7. **Before real sending:** clear `TEST_RECIPIENT`, and set `SHEET_TAB` to your real tab (`outreach` if you use the dashboard), `FOLLOWUP_1_DAYS=4` and `FOLLOWUP_2_DAYS=5`.

## 6. Run it automatically
**Mac:** to install it (runs every 3 minutes while your Mac is awake):
```sh
sed "s|__PROJECT_DIR__|$PWD|g" launchd/com.coldmailer.plist > ~/Library/LaunchAgents/com.coldmailer.plist
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.coldmailer.plist
```

To stop and uninstall it:
```sh
launchctl bootout gui/$(id -u)/com.coldmailer
rm ~/Library/LaunchAgents/com.coldmailer.plist
```

**Linux:** run `crontab -e` and add this line with your own path: `*/3 * * * * cd /path/to/coldmailer && .venv/bin/python run.py tick >> cron.log 2>&1`

Then just add contacts to the sheet. Leave `status` blank to send, or type `skip` to make the bot ignore a row.

## Dashboard
Add contacts, send what's due and switch between test and working mode from your browser. See [web/README.md](web/README.md) to run it.

The switch expects two tabs in your sheet, `test` and `outreach`.

## Commands
- `python run.py status`: totals, emails sent today and the next possible send time
- `python run.py preview 2`: show the next email for sheet row 2 without sending it
- `python run.py check`: look for replies and bounces now
- `python run.py tick`: do one run, sending at most one email
- `python run.py send`: send everything that is due, at the normal pace and limits
- Add `--dry-run` to any command to try it without sending or changing anything.

## If something goes wrong
Run `python run.py status`, and look at the sheet's `notes` column and `coldmailer.log`.

- **`Not sent: ...` in notes:** fix what it says, usually the template. The bot tries again by itself.
- **Login failed:** everything stops. Fix `.env`, then run `python run.py check` to start again.
- **`delivery unconfirmed` in notes:** the email may not have gone out. To resend, clear that row's `status`, `sent_at` and `message_ids`.
- **Never delete `state.json`.** The bot uses it to avoid sending twice.
- **Use networks you trust.** IITB's server certificates aren't checked, so a fake server could steal your token.
