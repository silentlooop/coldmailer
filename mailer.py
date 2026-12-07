"""Build emails and send them through IITB's SMTP server."""
import imaplib
import re
import smtplib
from contextlib import suppress
from email.headerregistry import Address
from email.message import EmailMessage
from email.policy import SMTP
from email.utils import format_datetime, make_msgid

from iitb_ssl import iitb_context


class TemporaryFailure(Exception):
    """4xx or network trouble. maybe_sent: the connection died while awaiting the final answer."""

    def __init__(self, message, maybe_sent=False):
        super().__init__(message)
        self.maybe_sent = maybe_sent


class PermanentFailure(Exception):
    """5xx. recipient_refused: the server rejected this address, not us or the message."""

    def __init__(self, message, recipient_refused=False):
        super().__init__(message)
        self.recipient_refused = recipient_refused


class AuthFailure(Exception):
    """The server rejected the LDAP ID or access token."""


def build_message(cfg, to_name, to_email, subject, body, now, references=(), attach_resume=False):
    msg = EmailMessage(policy=SMTP)
    msg["From"] = Address(cfg.sender_name, addr_spec=cfg.from_email)
    msg["To"] = Address(" ".join(to_name.split()), addr_spec=to_email)
    msg["Subject"] = subject
    msg["Date"] = format_datetime(now)
    msg["Message-ID"] = make_msgid(domain="iitb.ac.in")
    if references:
        msg["In-Reply-To"] = references[-1]
        msg["References"] = " ".join(references)
    msg.set_content(body + "\n", cte="quoted-printable")
    if attach_resume:
        msg.add_attachment(cfg.resume_path.read_bytes(), maintype="application", subtype="pdf",
                           filename=cfg.resume_path.name)
    return msg


def quote(body, sender_name, sent_at):
    lines = "\n".join(f"> {line}".rstrip() for line in body.splitlines())
    return f"\n\nOn {sent_at:%a, %d %b %Y at %H:%M}, {sender_name} wrote:\n{lines}"


def _check(code, reply, recipient=False):
    text = f"{code} {reply.decode(errors='replace') if isinstance(reply, bytes) else reply}"
    if 500 <= code < 600:
        raise PermanentFailure(text, recipient_refused=recipient)
    if not 200 <= code < 400:
        raise TemporaryFailure(text)


class Mailer:
    def __init__(self, cfg, smtp=smtplib.SMTP, imap=imaplib.IMAP4_SSL):
        self.cfg, self.smtp, self.imap = cfg, smtp, imap

    def send(self, msg, to_email):
        """Return once the server has accepted the email; otherwise raise a typed error."""
        data = re.sub(rb"(?m)^\.", b"..", msg.as_bytes())
        server = awaiting_verdict = None
        try:
            server = self.smtp(self.cfg.smtp_host, self.cfg.smtp_port, timeout=60)
            server.starttls(context=iitb_context())
            server.login(self.cfg.ldap_id, self.cfg.access_token)
            _check(*server.mail(self.cfg.from_email))
            _check(*server.rcpt(to_email), recipient=True)
            # smtplib's own data() can't tell "upload failed" (surely not delivered) from
            # "no answer after the upload" (may be delivered), so do the steps here.
            _check(*server.docmd("DATA"))
            server.send(data + b".\r\n")
            awaiting_verdict = True
            code, reply = server.getreply()
            awaiting_verdict = not 200 <= code < 600
            _check(code, reply)
        except smtplib.SMTPAuthenticationError as e:
            if e.smtp_code < 500:
                raise TemporaryFailure(str(e)) from e
            raise AuthFailure(f"SMTP login rejected: {e}") from e
        except smtplib.SMTPResponseException as e:
            _check(e.smtp_code, e.smtp_error)
            raise TemporaryFailure(str(e), bool(awaiting_verdict)) from e
        except TemporaryFailure as e:
            e.maybe_sent = bool(awaiting_verdict)
            raise
        except (OSError, smtplib.SMTPException) as e:
            raise TemporaryFailure(f"{type(e).__name__}: {e}", bool(awaiting_verdict)) from e
        finally:
            if server:
                with suppress(OSError, smtplib.SMTPException):
                    server.quit()
                server.close()

    def save_copy(self, msg):
        """Put a read copy in the Sent folder. The caller ignores any failure."""
        conn = self.imap(self.cfg.imap_host, self.cfg.imap_port, ssl_context=iitb_context(),
                         timeout=30)
        try:
            conn.login(self.cfg.ldap_id, self.cfg.access_token)
            result, data = conn.append(f'"{self.cfg.sent_folder}"', r"(\Seen)", None, msg.as_bytes())
            if result != "OK":
                raise OSError(f"could not save to {self.cfg.sent_folder}: {data}")
        finally:
            conn.shutdown()
