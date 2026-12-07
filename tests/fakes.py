"""Network-free stand-ins for the worksheet, SMTP server and IMAP server."""
import logging
import re
import smtplib
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from unittest import mock

import run
from config import Config
from gspread.utils import a1_to_rowcol
from inbox import Inbox
from sheet import COLUMNS, Sheet
from state import State
from timing import IST


def at(text):
    return datetime.strptime(text, "%Y-%m-%d %H:%M").replace(tzinfo=IST)


MON = at("2026-12-07 10:00")  # a Monday


class FakeWorksheet:
    def __init__(self, rows=(), header=COLUMNS):
        self.cells = [list(header)] + [[r.get(c, "") for c in header] for r in rows]
        self.col_count = len(header)
        self.writes, self.fail, self.before_read = [], False, None

    def get_all_values(self):
        if self.before_read:
            self.before_read(self)
        return [list(r) for r in self.cells]

    def add_cols(self, n):
        self.col_count += n

    def batch_update(self, data, value_input_option=None):
        if self.fail:
            raise ConnectionError("sheet down")
        assert value_input_option == "RAW"
        self.writes.append(data)
        for item in data:
            r, c = a1_to_rowcol(item["range"])
            assert c <= self.col_count
            for row in self.cells:
                row.extend([""] * (c - len(row)))
            self.cells[r - 1][c - 1] = item["values"][0][0]

    def row(self, number):
        return dict(zip(self.cells[0], self.cells[number - 1]))

    def set(self, number, column, value):
        self.cells[number - 1][self.cells[0].index(column)] = value


class FakeSender:
    def __init__(self):
        self.sent, self.copies, self.error, self.on_send = [], [], None, None

    def send(self, msg, to):
        if self.on_send:
            self.on_send()
        if self.error:
            raise self.error
        self.sent.append((msg, to))

    def save_copy(self, msg):
        self.copies.append(msg)


class FakeIMAP:
    """Records every command, so tests can prove that the mailbox is never modified."""

    def __init__(self):
        self.messages, self.commands, self.validity = {}, [], b"7"
        self.error = self.login_error = None

    def __call__(self, *args, **kwargs):
        if self.error:
            raise self.error
        return self

    def add(self, when, headers, body="", flags=""):
        uid = len(self.messages) + 1
        self.messages[uid] = (when, "".join(f"{k}: {v}\r\n" for k, v in headers.items()) + "\r\n",
                              body, flags)

    def login(self, *args):
        self.commands.append(("login",))
        if self.login_error:
            raise self.login_error

    def select(self, box, readonly=False):
        self.commands.append(("select", box, readonly))
        return "OK", [b"1"]

    def response(self, code):
        return code, [self.validity]

    def uid(self, command, *args):
        self.commands.append((command, *args))
        if command == "SEARCH":
            since = datetime.strptime(args[1], "%d-%b-%Y").date()
            hits = [str(u) for u, m in self.messages.items() if m[0].date() >= since]
            return "OK", [" ".join(hits).encode()]
        out = []
        for uid in map(int, args[0].split(",")):
            when, head, body, flags = self.messages[uid]
            payload = head if "HEADER.FIELDS" in args[1] else head + body
            info = f'{uid} (UID {uid} INTERNALDATE "{when:%d-%b-%Y %H:%M:%S %z}" BODY[] {{9}}'
            out += [(info.encode(), payload.encode()), b")"]
        return "OK", out

    def append(self, *args):
        self.commands.append(("append", *args))
        return "OK", []

    def shutdown(self):
        pass


class FakeSMTP:
    """replies: (code, text) or an exception for each step that should not simply succeed."""

    def __init__(self, **replies):
        self.replies, self.calls, self.data = replies, [], b""

    def __call__(self, host, port, timeout):
        self._step("connect", host, port)
        return self

    def _step(self, name, *args):
        self.calls.append((name, *args))
        reply = self.replies.get(name, (250, b"ok"))
        if isinstance(reply, Exception):
            raise reply
        return reply

    def starttls(self, context):
        self._step("starttls", context)

    def login(self, user, password):
        self._step("login", user, password)

    def mail(self, sender):
        return self._step("mail", sender)

    def rcpt(self, to):
        return self._step("rcpt", to)

    def docmd(self, command):
        return self.replies.get("docmd", (354, b"go"))

    def send(self, data):
        self._step("send")
        self.data = data

    def getreply(self):
        return self._step("getreply")

    def quit(self):
        raise smtplib.SMTPServerDisconnected("gone")

    def close(self):
        pass


class Case(unittest.TestCase):
    """A temp project with templates, a resume and helpers to run ticks."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)
        self.template("acme", "SUBJECT: Intern at {company}\n\nHi {name},\nOriginal text.")
        self.template("_followup_1", "Hi {name}, first nudge.")
        self.template("_followup_2", "Hi {name}, last nudge.")
        (self.dir / "resume.pdf").write_bytes(b"%PDF-1.4 test")
        self.cfg = Config("24x0001", "token", "Test Student", "sid", "Tab", self.dir / "sa.json",
                          self.dir / "resume.pdf", templates_dir=self.dir,
                          state_file=self.dir / "state.json", log_file=self.dir / "x.log")
        self.imap, self.sender = FakeIMAP(), FakeSender()
        run.log.handlers, run.log.propagate = [logging.NullHandler()], False
        self.load()

    def template(self, name, text):
        (self.dir / f"{name}.txt").write_text(text)

    def load(self, *rows):
        self.ws = FakeWorksheet(rows)

    def contact(self, email="asha@acme.com", company="Acme", name="Asha Rao", **extra):
        return {"email": email, "company": company, "name": name, **extra}

    def sent_contact(self, sent_at="2026-12-07 10:00", mid="<m1@iitb.ac.in>", **extra):
        return self.contact(**{"status": "sent", "sent_at": sent_at, "message_ids": mid, **extra})

    def state(self, **changes):
        state = State(self.cfg.state_file)
        if changes:
            state.update(changes)
            state.save()
        return state

    def sheet(self, dry_run=False):
        return Sheet(self.ws, "sid/Tab", dry_run)

    def tick(self, now=MON, dry_run=False):
        """Each call reloads state.json, exactly as separate launchd runs do."""
        return run.tick(self.sheet(dry_run), self.sender, Inbox(self.cfg, self.imap), now,
                        State(self.cfg.state_file, dry_run), self.cfg)

    def reply(self, when, sender="asha@acme.com", refs="", subject="Re: Intern", **more):
        headers = {"From": f"Someone <{sender}>", "Subject": subject, **more.pop("headers", {})}
        if refs:
            headers["References"] = refs
        self.imap.add(when, headers, **more)

    def no_jitter(self):
        patcher = mock.patch("run.random.uniform", return_value=0)
        patcher.start()
        self.addCleanup(patcher.stop)

    def status(self, number=2):
        return self.ws.row(number)["status"]


def searches(commands):
    return [c for c in commands if re.match("SEARCH", c[0])]
