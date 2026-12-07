"""Read-only inbox scan: finds new messages and says what kind each one is."""
import email
import imaplib
import re
from dataclasses import dataclass
from datetime import datetime, timedelta
from email.header import decode_header, make_header
from email.utils import parseaddr

from iitb_ssl import iitb_context
from mailer import AuthFailure, TemporaryFailure
from timing import IST

HEADERS = ("(UID INTERNALDATE BODY.PEEK[HEADER.FIELDS (FROM SUBJECT IN-REPLY-TO REFERENCES "
           "AUTO-SUBMITTED X-AUTOREPLY PRECEDENCE)])")
AUTO_SUBJECT = re.compile(r"out of (the )?office|automatic reply|auto-?\s?reply", re.I)
BOUNCE_SUBJECT = re.compile(r"undeliver(able|ed)|delivery status notification|"
                            r"mail delivery (failed|failure)|returned mail", re.I)


@dataclass
class Mail:
    uid: int
    sender: str
    subject: str
    ids: set         # Message-IDs in In-Reply-To and References
    arrived: datetime
    kind: str        # "reply", "auto" or "bounce"; "delay" = still being retried by the server
    text: str = ""   # full text, fetched for bounces only

    def mentions(self, address):
        """True if a bounce names this exact address (not merely a longer one containing it)."""
        return re.search(rf"(?<![\w.+-]){re.escape(address)}(?![\w-]|\.\w)", self.text, re.I)


def _decode(value):
    try:
        return " ".join(str(make_header(decode_header(value))).split())
    except (LookupError, ValueError, email.errors.HeaderParseError):
        return " ".join(str(value).split())


def classify(msg):
    sender, subject = parseaddr(str(msg.get("From", "")))[1].lower(), _decode(msg.get("Subject", ""))
    auto = str(msg.get("Auto-Submitted", "no")).split(";")[0].strip().lower()
    precedence = str(msg.get("Precedence", "")).strip().lower()
    if re.match(r"(mailer-daemon|postmaster)(@|$)", sender) or BOUNCE_SUBJECT.match(subject):
        kind = "bounce"
    elif (auto != "no" or "X-Autoreply" in msg or precedence in ("auto_reply", "bulk", "junk")
          or AUTO_SUBJECT.search(subject)):
        kind = "auto"
    else:
        kind = "reply"
    return sender, subject, kind


def _full_text(raw):
    """Raw source plus every decoded text part, so encoded bounces can be searched too."""
    parts = [p.get_payload(decode=True) or b"" for p in email.message_from_bytes(raw).walk()
             if p.get_content_maintype() == "text"]
    return b"\n".join([raw, *parts]).decode("utf-8", "replace")


class Inbox:
    def __init__(self, cfg, imap=imaplib.IMAP4_SSL):
        self.cfg, self.imap = cfg, imap

    def fetch_new(self, since, scope, saved):
        """Return ({"key", "uids"} still valid from `saved`, [Mail not in it]). Changes no flags."""
        conn = None
        try:
            conn = self.imap(self.cfg.imap_host, self.cfg.imap_port, ssl_context=iitb_context(),
                             timeout=30)
            self._login(conn)
            self._ok(conn.select("INBOX", readonly=True))
            # The key includes the sheet tab, so switching to a test tab and back rescans.
            key = f"{scope}:{conn.response('UIDVALIDITY')[1][0]}"
            day = (since - timedelta(days=1)).strftime("%d-%b-%Y")  # server may use another zone
            found = {int(u) for u in (self._ok(conn.uid("SEARCH", "SINCE", day))[0] or b"").split()}
            done = found & set(saved["uids"]) if saved and saved["key"] == key else set()
            new, mails = sorted(found - done), []
            for i in range(0, len(new), 200):
                mails += self._headers(conn, new[i:i + 200])
            return {"key": key, "uids": sorted(done)}, mails
        except (imaplib.IMAP4.error, OSError) as e:
            raise TemporaryFailure(f"IMAP: {type(e).__name__}: {e}") from e
        finally:
            if conn:
                conn.shutdown()

    def _login(self, conn):
        try:
            conn.login(self.cfg.ldap_id, self.cfg.access_token)
        except imaplib.IMAP4.abort:
            raise
        except imaplib.IMAP4.error as e:
            if "UNAVAILABLE" in str(e).upper():
                raise
            raise AuthFailure(f"IMAP login rejected: {e}") from e

    @staticmethod
    def _ok(response):
        if response[0] != "OK":
            raise imaplib.IMAP4.error(f"unexpected answer {response}")
        return response[1]

    def _headers(self, conn, uids):
        data = self._ok(conn.uid("FETCH", ",".join(map(str, uids)), HEADERS))
        mails = []
        for i, item in enumerate(data):
            if not isinstance(item, tuple):
                continue
            after = data[i + 1] if i + 1 < len(data) and isinstance(data[i + 1], bytes) else b""
            info = item[0] + after  # some servers put UID after the header block
            msg = email.message_from_bytes(item[1])
            sender, subject, kind = classify(msg)
            uid = int(re.search(rb"UID (\d+)", info).group(1))
            when = re.search(rb'INTERNALDATE "([^"]+)"', info).group(1).decode().strip()
            links = msg.get_all("In-Reply-To", []) + msg.get_all("References", [])
            mail = Mail(uid, sender, subject, set(re.findall(r"<[^<>\s]+>", " ".join(map(str, links)))),
                        datetime.strptime(when, "%d-%b-%Y %H:%M:%S %z").astimezone(IST), kind)
            if kind == "bounce":
                body = self._ok(conn.uid("FETCH", str(uid), "(BODY.PEEK[])"))
                mail.text = _full_text(next((p[1] for p in body if isinstance(p, tuple)), b""))
                actions = re.findall(r"(?mi)^action:\s*(\w+)", mail.text)
                if (actions and "failed" not in map(str.lower, actions)) or "delay" in subject.lower():
                    mail.kind = "delay"
            mails.append(mail)
        return mails
