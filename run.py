#!/usr/bin/env python3
"""Cold email sender: tick | send | status | check | preview <row>. See README.md."""
import argparse
import json
import logging
import os
import random
import signal
import sys
import threading
from collections import Counter
from datetime import datetime, timedelta
from email.errors import MessageError

import config
import templates_store as templates
import timing
from inbox import Inbox
from mailer import (AuthFailure, Mailer, PermanentFailure, TemporaryFailure, build_message, quote)
from ratelimit import Limiter
from sheet import NOT_SENT, Row, RowChanged, open_sheet
from state import State, file_lock

log = logging.getLogger("coldmailer")
CHECK_EVERY = timedelta(minutes=10)
BACKOFF = timedelta(minutes=30)
NEXT_STAGE = {"queued": "sent", "sent": "followup_1", "followup_1": "followup_2"}
STAMP_COLUMN = {"sent": "sent_at", "followup_1": "followup_1_at", "followup_2": "followup_2_at"}
WATCHED = ("sent", "followup_1", "followup_2", "no_reply")  # rows whose replies matter


def event(action, row, result, level=logging.INFO):
    where = f"row {row.number} | {row.email}" if row else "- | -"
    log.log(level, "%s | %s | %s", action, where, " ".join(str(result).split()))


def write(sheet, row, action, **changes):
    """Update a row; False if the user changed it meanwhile (then it is left alone)."""
    try:
        sheet.update(row, **changes)
    except RowChanged as e:
        event(action, row, e, logging.WARNING)
        return False
    event(action, row, changes.get("note") or changes.get("status"))
    return True


# --- replies and bounces ---

def rows_for(mail, rows):
    """The rows a message is about: by Message-ID, or by address if it arrived after sent_at."""
    rows = [r for r in rows if r.status in WATCHED]
    after = [r for r in rows if (sent := timing.parse(r["sent_at"])) and mail.arrived >= sent]
    if mail.kind in ("bounce", "delay"):
        return ([r for r in rows if any(i in mail.text for i in r.ids)]
                or [r for r in after if mail.mentions(r.email)])
    return [r for r in rows if mail.ids & set(r.ids) or (r in after and r.email == mail.sender)]


def check_replies(sheet, inbox, now, state, own_address):
    rows = [r for r in sheet.rows() if r.status in WATCHED]
    since = min(filter(None, (timing.parse(r["sent_at"]) for r in rows)), default=now)
    seen, mails = inbox.fetch_new(since, sheet.scope, state.get("inbox"))
    try:
        for mail in mails:
            about = f"{mail.sender}: {mail.subject[:80]}"
            changes = {"reply": {"status": "replied", "replied_at": timing.fmt(mail.arrived),
                                 "note": f"Reply from {about}"},
                       "bounce": {"status": "bounced", "note": f"Bounce from {about}"},
                       "delay": {"note": f"Delivery delayed, {about}"},
                       "auto": {"note": f"Auto-reply from {about}"}}[mail.kind]
            matches = [] if mail.sender == own_address else rows_for(mail, rows)
            # A UID counts as processed only once every resulting sheet update worked.
            if all([write(sheet, row, mail.kind, **changes) for row in matches]):
                seen["uids"].append(mail.uid)
    finally:
        state["inbox"] = seen
        state.save()
    state["last_check"] = now.isoformat()
    state.pop("auth_failed", None)
    state.save()


# --- choosing and composing the next email ---

def due_at(row, cfg):
    """When the row's next step is due; None if its timestamp is unreadable."""
    column, days = {"sent": ("sent_at", cfg.followup_1_days),
                    "followup_1": ("followup_1_at", cfg.followup_2_days),
                    "followup_2": ("followup_2_at", cfg.no_reply_days)}[row.status]
    start = timing.parse(row[column])
    return start and timing.add_working_days(start, days)


def due_followups(rows, now, cfg):
    due = [(due_at(r, cfg), r) for r in rows if r.status in ("sent", "followup_1")]
    # Unreadable timestamps sort last; compose() turns them into a note.
    return [r for when, r in sorted(due, key=lambda d: d[0] or now) if when is None or when <= now]


def new_rows(rows, now, cfg):
    """Queued rows in sheet order, minus companies that already got their quota today."""
    today = Counter(r["company"].lower() for r in rows if r["sent_at"][:10] == timing.fmt(now)[:10])
    return [r for r in rows if r.status == "queued"
            and today[r["company"].lower()] < cfg.max_new_per_company_per_day]


def compose(cfg, state, row, now):
    """Build the row's next email. Returns (message, envelope address, original email or None)."""
    if not config.EMAIL_RE.fullmatch(row.email):
        raise templates.TemplateError("invalid email address")
    stage, original, refs = NEXT_STAGE[row.status], None, row.ids
    if stage == "sent":
        if row["sent_at"] or refs:
            raise templates.TemplateError("already emailed; clear sent_at and message_ids to resend")
        subject, body = templates.render_first(cfg.templates_dir, row)
        original = {"subject": subject, "body": body, "at": now.isoformat()}
    else:
        if not refs or not due_at(row, cfg):
            raise templates.TemplateError("message_ids or the last send time is missing or unreadable")
        body = templates.render_followup(cfg.templates_dir, row, stage)
        first = state["originals"].get(refs[0])
        if not first:  # state.json was lost: fall back to the template as it is now
            subject, text = templates.render_first(cfg.templates_dir, row)
            first = {"subject": subject, "body": text,
                     "at": (timing.parse(row["sent_at"]) or now).isoformat()}
        subject = "Re: " + first["subject"]
        if cfg.quote_original:
            body += quote(first["body"], cfg.sender_name, datetime.fromisoformat(first["at"]))
    to = cfg.test_recipient or row.email
    try:
        msg = build_message(cfg, row["name"], to, subject, body, now, refs, stage == "sent")
    except (ValueError, IndexError, MessageError) as e:
        raise templates.TemplateError(f"cannot build the email: {e}") from e
    return msg, to, original


def next_send_time(state, limiter, now):
    """Earliest moment the window, backoff, jitter and both buckets all allow a send."""
    waits = [datetime.fromisoformat(state[k]) for k in ("backoff_until", "next_send_after")
             if state.get(k)]
    return timing.next_open(max([now, limiter.next_available(now), *waits]))


# --- sending ---

def record_sent(sheet, state, rec, note=""):
    """Write a finished send to the sheet, then forget the pending record."""
    row = Row(rec["row"], dict(rec["data"]))
    if not write(sheet, row, rec["stage"], note=note, status=rec["stage"],
                 message_ids=" ".join([*row.ids, rec["message_id"]]),
                 **{STAMP_COLUMN[rec["stage"]]: rec["at"]}):
        return  # stays pending, which also blocks any further email to this address
    settle(state, rec)


def settle(state, rec):
    if rec["original"]:
        state["originals"][rec["message_id"]] = rec["original"]
    state["pending"].remove(rec)
    state.save()


def reconcile(sheet, state):
    """Record sends that an earlier run could not. Never resends anything."""
    for rec in [r for r in state["pending"] if r["scope"] == sheet.scope]:
        if any(rec["message_id"] in r.ids for r in sheet.rows()):
            settle(state, rec)
        else:
            record_sent(sheet, state, rec, "" if rec["accepted"] else
                        f"{rec['stage']}: run was interrupted, delivery unconfirmed; treated as sent")


def send(sheet, sender, now, state, limiter, row, msg, to, original):
    if state.readonly:
        event("would send " + NEXT_STAGE[row.status], row, msg["Subject"])
        return "dry-run"
    if not limiter.try_take():
        return "waiting"
    rec = {"scope": sheet.scope, "row": row.number, "data": dict(row.data),
           "stage": NEXT_STAGE[row.status], "message_id": str(msg["Message-ID"]),
           "at": timing.fmt(now), "original": original, "accepted": False}
    state["pending"].append(rec)
    state["limiter"] = limiter.to_dict()
    state["next_send_after"] = (now + timedelta(seconds=random.uniform(30, 120))).isoformat()
    state.save()  # token and pending record are on disk before SMTP starts
    try:
        sender.send(msg, to)
    except TemporaryFailure as e:
        state["backoff_until"] = (now + BACKOFF).isoformat()
        event("send failed (temporary)", row, e, logging.WARNING)
        if e.maybe_sent:
            state.save()
            record_sent(sheet, state, rec, f"{rec['stage']}: connection lost at the end, "
                                           "delivery unconfirmed; treated as sent")
            return "unconfirmed"
        state["pending"].remove(rec)
        state.save()
        return "backoff"
    except AuthFailure as e:
        state["pending"].remove(rec)
        return stop_for_auth(state, now, e)
    except PermanentFailure as e:
        state["pending"].remove(rec)
        if not e.recipient_refused:  # the server objects to us, not to this contact
            state["backoff_until"] = (now + BACKOFF).isoformat()
        state.save()
        if e.recipient_refused:
            write(sheet, row, "send refused", status="bounced", note=f"Recipient refused: {e}"[:200])
            return "bounced"
        write(sheet, row, "send rejected", note=f"{NOT_SENT}server rejected the email: {e}"[:200])
        return "backoff"
    rec["accepted"] = True
    state.save()
    record_sent(sheet, state, rec)
    try:
        sender.save_copy(msg)
    except Exception as e:  # harmless by design: the email itself is sent and recorded
        event("save to Sent folder failed", row, e, logging.WARNING)
    return "sent"


def stop_for_auth(state, now, error):
    state["auth_failed"] = {"at": timing.fmt(now), "reason": str(error)}
    state.save()
    event("AUTH FAILURE", None, f"ALL SENDING STOPPED: {error}. Fix .env, then run: python run.py check",
          logging.CRITICAL)
    return "auth-failed"


def tick(sheet, sender, inbox, now, state, cfg):
    """One short run: reconcile, check replies, advance statuses, send at most one email."""
    reconcile(sheet, state)
    if state.get("auth_failed"):
        return "auth-failed"
    limiter = Limiter(cfg, now, state.get("limiter"))
    may_send = next_send_time(state, limiter, now) <= now
    rows = sheet.rows()
    last = state.get("last_check")
    check_due = (any(r.status in WATCHED for r in rows)
                 and (not last or now - datetime.fromisoformat(last) >= CHECK_EVERY))
    followups_ok = may_send and bool(due_followups(rows, now, cfg))
    if check_due or followups_ok:
        try:
            check_replies(sheet, inbox, now, state, cfg.from_email)
        except TemporaryFailure as e:
            event("reply check failed", None, e, logging.WARNING)
            followups_ok = False  # never follow up without knowing whether they replied
        except AuthFailure as e:
            return stop_for_auth(state, now, e)
        rows = sheet.rows()
    for row in rows:
        if row.status == "followup_2" and (due := due_at(row, cfg)) and due <= now:
            write(sheet, row, "no_reply", status="no_reply")
    if not may_send:
        return "waiting"
    held = {Row(0, rec["data"]).email for rec in state["pending"]}
    for row in (due_followups(rows, now, cfg) if followups_ok else []) + new_rows(rows, now, cfg):
        if row.email in held:
            continue
        try:
            msg, to, original = compose(cfg, state, row, now)
        except templates.TemplateError as e:
            if NOT_SENT + str(e) not in row["notes"]:
                write(sheet, row, "skipped", note=NOT_SENT + str(e))
            continue
        return send(sheet, sender, now, state, limiter, row, msg, to, original)
    return "nothing to send"


# --- sending everything that is due ---

STOPPED_BECAUSE = {
    "nothing to send": "Nothing left to send.",
    "backoff": "The mail server refused. Try again in 30 minutes.",
    "unconfirmed": "The connection dropped during a send. Check that contact's notes.",
    "auth-failed": "IITB login failed. Fix .env, then run: python run.py check",
}


def send_all(sheet, sender, inbox, cfg, stop, report):
    """Repeat tick until nothing is due, waiting out the pacing. Returns (emails sent, why it ended)."""
    sent = 0
    while not stop.is_set():
        now = timing.now_ist()
        if not timing.in_window(now):
            return sent, f"The send window is closed. It opens {timing.fmt(timing.next_open(now))} IST."
        # locked per email, so a scheduled run can still check replies during the waits
        with file_lock(cfg.state_file.with_suffix(".lock")) as locked:
            result = tick(sheet, sender, inbox, now, State(cfg.state_file), cfg) if locked else "busy"
        if result in ("sent", "bounced"):
            sent += result == "sent"
            report(sent, "Sending")
        elif result == "busy":
            stop.wait(5)
        elif result == "waiting":
            rows = sheet.rows()
            if not (due_followups(rows, now, cfg) or new_rows(rows, now, cfg)):
                return sent, STOPPED_BECAUSE["nothing to send"]
            state = State(cfg.state_file)
            when = next_send_time(state, Limiter(cfg, now, state.get("limiter")), now)
            if when.date() != now.date():
                return sent, "Today's limit or send window is used up."
            report(sent, f"Next email at {when:%H:%M} IST")
            stop.wait(max(1, (when - now).total_seconds()))
        else:
            return sent, STOPPED_BECAUSE[result]
    return sent, "Stopped."


def run_send(cfg):
    """The `send` command. send.json tells the dashboard how it is going."""
    path = cfg.state_file.with_name("send.json")
    count = 0

    def report(sent, message, running=True):
        nonlocal count
        count = sent
        tmp = path.with_name(path.name + ".tmp")
        tmp.write_text(json.dumps({"pid": os.getpid(), "running": running, "sent": sent, "message": message}))
        os.replace(tmp, path)
        if sys.stdout.isatty():
            print(f"{sent} sent. {message}")

    stop = threading.Event()
    for number in (signal.SIGINT, signal.SIGTERM):  # finish the current email, then stop
        signal.signal(number, lambda *_: stop.set())
    with file_lock(path.with_suffix(".lock")) as locked:
        if not locked:
            print("Already sending.")
            return 0
        report(0, "Starting")
        try:
            sheet = open_sheet(cfg)
            sent, why = send_all(sheet, Mailer(cfg), Inbox(cfg), cfg, stop, report)
            unsendable = sum(r.status == "queued" and r["notes"].startswith(NOT_SENT) for r in sheet.rows())
        except Exception as e:  # e.g. no network
            event("send failed", None, f"{type(e).__name__}: {e}", logging.ERROR)
            report(count, f"Sending failed: {type(e).__name__}. See coldmailer.log.", running=False)
            return 1
        if unsendable:
            why += f" {unsendable} could not be sent; see their notes."
        report(sent, why, running=False)
        return 0


# --- command line ---

def show_status(sheet, now, state, cfg):
    rows, limiter = sheet.rows(), Limiter(cfg, now, state.get("limiter"))
    for status, count in Counter(r.status for r in rows).most_common():
        print(f"{status:<12} {count}")
    today = sum(r[c][:10] == timing.fmt(now)[:10] for r in rows for c in STAMP_COLUMN.values())
    print(f"\nSent today:   {today}")
    print(f"Pace bucket:  {limiter.pace.tokens:.2f} of {cfg.pace_burst} tokens")
    print(f"Daily bucket: {limiter.daily.tokens:.0f} of {cfg.daily_limit} tokens")
    backoff = state.get("backoff_until")
    active = backoff and datetime.fromisoformat(backoff) > now
    print("Backoff:      " + (f"until {timing.fmt(datetime.fromisoformat(backoff))}" if active else "none"))
    if state.get("auth_failed"):
        print(f"Next send:    STOPPED since {state['auth_failed']['at']}: {state['auth_failed']['reason']}\n"
              "              Fix .env, then run: python run.py check")
    else:
        print(f"Next send:    {timing.fmt(next_send_time(state, limiter, now))} IST at the earliest")
    if state["pending"]:
        print(f"Unrecorded:   {len(state['pending'])} send(s) not yet written to the sheet")
    if cfg.test_recipient:
        print(f"TEST MODE:    all email goes to {cfg.test_recipient}")


def show_preview(sheet, now, state, cfg, number):
    row = next((r for r in sheet.rows() if r.number == number), None)
    if not row or row.status not in NEXT_STAGE:
        return print(f"Row {number}: " + (f"status is {row.status}, no email to send" if row else "no contact here"))
    try:
        msg, _, _ = compose(cfg, state, row, now)
    except templates.TemplateError as e:
        return print(f"Row {number}: {NOT_SENT}{e}")
    body = msg.get_body()
    for name, value in msg.items():
        print(f"{name}: {value}")
    print(f"\n{body.get_content()}" + "".join(f"\n[attached: {a.get_filename()}]" for a in msg.iter_attachments()))


def setup_logging(cfg, dry_run):
    formatter = logging.Formatter(("DRY RUN | " if dry_run else "") + "%(asctime)s | %(message)s",
                                  "%Y-%m-%d %H:%M:%S")
    formatter.converter = lambda ts: datetime.fromtimestamp(ts, timing.IST).timetuple()
    handlers = [logging.StreamHandler()] + ([] if dry_run else [logging.FileHandler(cfg.log_file)])
    for handler in handlers:
        handler.setFormatter(formatter)
        log.addHandler(handler)
    log.setLevel(logging.INFO)


def execute(args, cfg):
    readonly = args.dry_run or args.command in ("status", "preview")
    state, now = State(cfg.state_file, readonly), timing.now_ist()
    sheet, inbox = open_sheet(cfg, readonly), Inbox(cfg)
    if args.command == "status":
        show_status(sheet, now, state, cfg)
    elif args.command == "preview":
        show_preview(sheet, now, state, cfg, args.row)
    elif args.command == "check":
        reconcile(sheet, state)
        try:
            check_replies(sheet, inbox, now, state, cfg.from_email)
        except AuthFailure as e:
            stop_for_auth(state, now, e)
            return 1
        print("Reply check done.")
    else:
        result = tick(sheet, Mailer(cfg), inbox, now, state, cfg)
        if sys.stdout.isatty():
            print(f"tick: {result}")
        return int(result == "auth-failed")
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(description="Sheet-driven cold email sender")
    parser.add_argument("command", choices=("tick", "send", "status", "check", "preview"),
                        help="tick: one run; send: everything due now; status: summary; check: reply scan only; "
                             "preview: show a row's next email")
    parser.add_argument("row", type=int, nargs="?", help="sheet row number (preview only)")
    parser.add_argument("--dry-run", action="store_true", help="no sending, sheet writes or state changes")
    args = parser.parse_args(argv)
    if (args.command == "preview") != (args.row is not None):
        parser.error("preview needs a row number; the other commands take none")
    if args.command == "send" and args.dry_run:
        parser.error("send has no dry run; use preview or tick --dry-run")
    try:
        cfg = config.load()
    except config.ConfigError as e:
        print(e, file=sys.stderr)
        return 2
    setup_logging(cfg, args.dry_run)
    if args.command == "send":
        return run_send(cfg)
    try:
        if args.dry_run or args.command in ("status", "preview"):
            return execute(args, cfg)
        with file_lock(cfg.state_file.with_suffix(".lock")) as locked:
            if not locked:
                print("Another run is in progress.")
                return 0
            return execute(args, cfg)
    except Exception as e:  # e.g. no network: log one line, and the next run tries again
        event(f"{args.command} failed", None, f"{type(e).__name__}: {e}", logging.ERROR)
        return 1


if __name__ == "__main__":
    sys.exit(main())
