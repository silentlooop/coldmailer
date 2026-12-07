# coldmailer

Sends cold emails from an IITB account, follows up when there is no reply, and records everything in a Google Sheet. You write the emails and add the contacts. Once someone replies, the bot never emails them again.

## Install

Needs Python 3.10 or newer from python.org or Homebrew. Apple's own `/usr/bin/python3` won't work, because its TLS library can't connect to IITB's servers.

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env
```

Copy your resume to `resume.pdf`. On macOS, keep the project out of Desktop, Documents and Downloads, because launchd jobs can't read those folders by default.

The commands below use `python`; run `source .venv/bin/activate` first.

## Google Sheet setup (5 minutes)

1. Open [console.cloud.google.com](https://console.cloud.google.com) and create a project.
2. Go to **APIs & Services → Library**, find **Google Sheets API** and click **Enable**.
3. Go to **APIs & Services → Credentials → Create credentials → Service account**. Any name works, and it needs no roles.
4. Open the service account, then **Keys → Add key → Create new key → JSON**. Save the file as `service_account.json` in this folder.
5. Copy the service account's email (`...@....iam.gserviceaccount.com`). In your Google Sheet, click **Share** and add that email as an **Editor**.

If your Google account's organisation blocks key creation, use a personal Google account.

## Settings (`.env`)

| Setting | Meaning |
|---|---|
| `LDAP_ID`, `ACCESS_TOKEN` | IITB login. The LDAP ID goes in without `@iitb.ac.in`. |
| `SENDER_NAME` | Your name as recipients see it |
| `SPREADSHEET_ID`, `SHEET_TAB` | The ID from the sheet's URL, and the tab name |
| `SERVICE_ACCOUNT_FILE`, `RESUME_PATH` | File paths |
| `TEST_RECIPIENT` | If set, every email goes here instead of to the contact |
| `FOLLOWUP_1_DAYS`, `FOLLOWUP_2_DAYS`, `NO_REPLY_DAYS` | Working days between steps (4, 5, 5) |
| `QUOTE_ORIGINAL` | Quote the first email under follow-ups (`true`) |
| `PACE_BURST`, `PACE_REFILL_SECONDS` | At most 2 emails back to back, then one every 300 s |
| `DAILY_LIMIT` | Emails per working day, follow-ups included (15). A change applies on the next run. |
| `MAX_NEW_PER_COMPANY_PER_DAY` | First emails per company per day (2) |
| `SENT_FOLDER` | IMAP folder for sent copies (`Sent`) |

## The sheet

Row 1 is the header. Columns can be in any order, extra columns are left alone, and missing ones are created on the first run.

- **You fill:** `name`, `email`, `company`, and optionally `template`. Leave `status` blank to queue the row.
- **The bot fills:** `status`, `sent_at`, `followup_1_at`, `followup_2_at`, `replied_at`, `message_ids`, `notes`.

| Status | Meaning |
|---|---|
| blank or `queued` | First email is waiting to go out |
| `sent` → `followup_1` → `followup_2` → `no_reply` | Moves forward by itself |
| `replied`, `bounced` | Final |
| `skip`, or any other word | The bot never touches the row |

Sorting or inserting rows while the bot runs is fine: it finds the row again before writing. Don't edit `message_ids` or the timestamps, because threading and timing depend on them.

## Templates

`templates/<company-slug>.txt` is the first email, so "Example Company" uses `example-company.txt`. To use another file, put its name in the `template` column.

```
SUBJECT: Summer 2027 internship at {company}

Hi {name},
...
```

- Placeholders are `{name}` (the first word of the name), `{full_name}` and `{company}`. Leave titles like "Dr." out of the name column.
- Follow-ups use `<slug>.followup_1.txt` and `<slug>.followup_2.txt` if they exist, otherwise `_followup_1.txt` and `_followup_2.txt`. They have no SUBJECT line.
- If a template is missing or a placeholder can't be filled, the row is skipped and `notes` says `Not sent: ...`. Fix the cause and it goes out on a later run.

## Commands

```sh
python run.py preview 2    # the next email for sheet row 2, not sent
python run.py status       # counts, tokens left, next send time, any stop
python run.py check        # reply and bounce scan only
python run.py tick         # one run; sends at most one email
python run.py tick --dry-run
```

`--dry-run` works with every command: no sending, no sheet writes, no state changes.

## Test before the first real send

Use a separate tab, because test sends update the sheet like real ones. Run this Mon–Fri between 09:30 and 18:00 IST; nothing is sent outside that window.

1. Add a tab called `Test`. Copy the header row and add one contact: your name, a made-up address such as `test@example.com`, and company `Example Company`. The made-up address is never emailed.
2. In `.env`, set:
   ```
   SHEET_TAB=Test
   TEST_RECIPIENT=you@gmail.com
   FOLLOWUP_1_DAYS=0
   FOLLOWUP_2_DAYS=1
   ```
3. Run `python run.py preview 2`, then `python run.py tick`. The email arrives in Gmail with your resume, and the row shows `sent`.
4. Wait about 2 minutes and run `tick` again. The follow-up arrives in the same Gmail thread, and the row shows `followup_1`.
5. Reply from Gmail. When the reply has reached your IITB inbox, run `python run.py check`. The row shows `replied`.
6. Set `FOLLOWUP_2_DAYS=0`, wait 5 minutes and run `tick` again. The second follow-up would now be due, but nothing is sent and the row stays `replied`.
7. Restore `SHEET_TAB`, `FOLLOWUP_1_DAYS=4` and `FOLLOWUP_2_DAYS=5`, and **clear `TEST_RECIPIENT`**. If it stays set on the real tab, rows are marked `sent` though the contacts got nothing. `status` prints `TEST MODE` while it is set.

If launchd is already installed, uninstall it while you test.

## Run automatically

**macOS (launchd).** From the project folder:

```sh
# install (runs every 3 minutes while the Mac is awake)
sed "s|__PROJECT_DIR__|$PWD|g" launchd/com.coldmailer.plist > ~/Library/LaunchAgents/com.coldmailer.plist
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.coldmailer.plist

# check it: "last exit code = 0"
launchctl print gui/$(id -u)/com.coldmailer | grep "last exit code"

# uninstall
launchctl bootout gui/$(id -u)/com.coldmailer
rm ~/Library/LaunchAgents/com.coldmailer.plist
```

**Linux (cron).** Run `crontab -e` and add:

```
*/3 * * * * /path/to/coldmailer/.venv/bin/python /path/to/coldmailer/run.py tick >> /path/to/coldmailer/cron.log 2>&1
```

Run it on one machine only. When moving to a server, uninstall launchd first and copy `state.json` along with `.env`, `service_account.json` and the resume.

## When something goes wrong

Look at `coldmailer.log` and `python run.py status`.

- **Login rejected.** All sending and checking stops, so that repeated bad logins can't lock your account. Fix `ACCESS_TOKEN` in `.env`, then run `python run.py check`. A successful login there resumes everything.
- **Server or network trouble.** Sending pauses for 30 minutes, then resumes by itself.
- **The server refuses the recipient.** The row becomes `bounced`. If it rejects the sender or the message instead (a quota, for example), the contact isn't marked bounced: the reason goes in `notes` and it retries after 30 minutes.
- **`delivery unconfirmed; treated as sent`.** The run was cut off mid-send, so the email may or may not have gone out. The bot never risks sending it twice. To send it again, clear the row's `status`, `sent_at` and `message_ids`.
- **`state.json`** holds the rate limits, unrecorded sends and the text of each first email. Don't delete it.

## Limits

- Only the IITB inbox is scanned, so a reply that lands in spam or that you move to another folder first is missed. Set the row's status to `replied` yourself.
- IITB's servers need an old TLS setup in which the server's certificate isn't checked. On an untrusted network, someone could impersonate the server and capture your token. Prefer networks you trust.

## Tests

```sh
python -m unittest
```
