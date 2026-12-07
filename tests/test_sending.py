import email
import smtplib
import ssl
from datetime import timedelta
from email.policy import default

import run
from mailer import AuthFailure, Mailer, PermanentFailure, TemporaryFailure, build_message
from tests.fakes import MON, Case, FakeIMAP, FakeSMTP, at

FRI = at("2026-12-11 10:00")  # follow-up 1 is due: Monday + 4 working days


class Flow(Case):
    def setUp(self):
        super().setUp()
        self.no_jitter()

    def test_whole_sequence_is_threaded(self):
        self.load(self.contact())
        self.assertEqual(self.tick(), "sent")
        first, to = self.sender.sent[0]
        row = self.ws.row(2)
        self.assertEqual(to, "asha@acme.com")
        self.assertEqual((row["status"], row["sent_at"]), ("sent", "2026-12-07 10:00"))
        self.assertEqual(row["message_ids"], first["Message-ID"])
        self.assertTrue(first["Message-ID"].endswith("@iitb.ac.in>"))
        self.assertEqual(first["Subject"], "Intern at Acme")
        self.assertEqual([a.get_filename() for a in first.iter_attachments()], ["resume.pdf"])
        self.assertEqual(len(self.sender.copies), 1)
        self.assertEqual(len(self.ws.writes), 1)  # one batch call for the whole row

        self.assertEqual(self.tick(FRI - timedelta(minutes=1)), "nothing to send")
        # Editing the template later must not change the subject or the quoted text.
        self.template("acme", "SUBJECT: Edited\n\nEdited body")
        self.assertEqual(self.tick(FRI), "sent")
        second = self.sender.sent[1][0]
        self.assertEqual(second["Subject"], "Re: Intern at Acme")
        self.assertEqual(second["In-Reply-To"], first["Message-ID"])
        self.assertEqual(second["References"], first["Message-ID"])
        self.assertEqual(list(second.iter_attachments()), [])
        self.assertIn("Hi Asha, first nudge.\n\nOn Mon, 07 Dec 2026 at 10:00, Test Student wrote:\n"
                      "> Hi Asha,\n> Original text.", second.get_content().replace("\r\n", "\n"))

        self.assertEqual(self.tick(at("2026-12-18 09:59")), "nothing to send")
        self.assertEqual(self.tick(at("2026-12-18 10:00")), "sent")
        third = self.sender.sent[2][0]
        self.assertEqual(third["In-Reply-To"], second["Message-ID"])
        self.assertEqual(third["References"], f"{first['Message-ID']} {second['Message-ID']}")
        self.assertEqual(third["Subject"], "Re: Intern at Acme")
        self.assertEqual(self.status(), "followup_2")
        self.assertEqual(len(self.ws.row(2)["message_ids"].split()), 3)

        self.tick(at("2026-12-25 09:59"))
        self.assertEqual(self.status(), "followup_2")
        self.tick(at("2026-12-25 10:00"))
        self.assertEqual(self.status(), "no_reply")
        self.tick(at("2027-01-25 10:00"))
        self.assertEqual(len(self.sender.sent), 3)

    def test_lost_state_falls_back_to_template(self):
        self.load(self.sent_contact())
        self.cfg.quote_original = False
        self.tick(FRI)
        msg = self.sender.sent[0][0]
        self.assertEqual(msg["Subject"], "Re: Intern at Acme")
        self.assertNotIn("wrote:", msg.get_content())

    def test_company_followup_template_wins(self):
        self.template("acme.followup_1", "Custom for {full_name}")
        self.load(self.sent_contact())
        self.tick(FRI)
        self.assertTrue(self.sender.sent[0][0].get_content().startswith("Custom for Asha Rao"))

    def test_priority_oldest_followup_then_sheet_order(self):
        self.cfg.pace_burst = 10
        self.load(self.contact("new1@acme.com"),
                  self.sent_contact("2026-12-04 12:00", "<b@x>", email="late@acme.com"),
                  self.contact("new2@acme.com"),
                  self.sent_contact("2026-12-03 12:00", "<a@x>", email="later@acme.com"))
        for _ in range(4):
            self.tick(FRI)
        self.assertEqual([to for _, to in self.sender.sent],
                         ["later@acme.com", "late@acme.com", "new1@acme.com", "new2@acme.com"])

    def test_company_cap_counts_today_only(self):
        self.cfg.pace_burst = 10
        self.template("other", "SUBJECT: S\nB")
        self.load(self.sent_contact("2026-12-04 10:00", "<a@x>", email="old@acme.com"),
                  *[self.contact(f"n{i}@acme.com", company=c) for i, c in enumerate(["Acme", "ACME", "Acme"])],
                  self.contact("x@other.com", company="Other"))
        for _ in range(5):
            self.tick()
        self.assertEqual([to for _, to in self.sender.sent], ["n0@acme.com", "n1@acme.com", "x@other.com"])
        self.assertEqual(self.tick(MON + timedelta(days=1)), "sent")

    def test_zero_day_followup_for_testing(self):
        self.cfg.followup_1_days = 0
        self.cfg.test_recipient = "me@gmail.com"
        self.load(self.contact())
        self.assertEqual([self.tick(), self.tick()], ["sent", "sent"])
        self.assertEqual([to for _, to in self.sender.sent], ["me@gmail.com"] * 2)
        self.assertNotIn(b"asha@acme.com", self.sender.sent[0][0].as_bytes())
        self.assertEqual(self.status(), "followup_1")

    def test_skip_unknown_and_final_statuses_untouched(self):
        self.load(*[self.sent_contact(status=s) for s in ("skip", "maybe later", "replied", "bounced")])
        before = [list(r) for r in self.ws.cells]
        self.reply(at("2026-12-08 10:00"), refs="<m1@iitb.ac.in>")
        for day in (FRI, at("2027-01-25 10:00")):
            self.assertEqual(self.tick(day), "nothing to send")
        self.assertEqual((self.ws.cells, self.ws.writes, self.sender.sent), (before, [], []))

    def test_bad_rows_get_a_note_and_do_not_block(self):
        self.template("typo", "SUBJECT: S\nHi {nmae}")
        self.template("brace", "SUBJECT: S\nHi {name")
        self.load(self.contact(company="Nowhere"), self.contact(template="typo"),
                  self.contact(template="brace"), self.contact(name=""),
                  self.contact("a@x.com, b@x.com"), self.contact(template="../acme"),
                  self.contact(sent_at="2026-12-01 10:00"), self.contact("good@acme.com"))
        self.assertEqual(self.tick(), "sent")
        for number, text in enumerate(["missing template nowhere.txt", "unknown placeholder {nmae}",
                                       "unmatched brace", "{name} is used", "invalid email",
                                       "no usable template", "already emailed"], 2):
            self.assertIn("Not sent: ", self.ws.row(number)["notes"])
            self.assertIn(text, self.ws.row(number)["notes"])
            self.assertEqual(self.status(number), "")
        self.assertEqual([to for _, to in self.sender.sent], ["good@acme.com"])
        writes = len(self.ws.writes)
        self.tick()
        self.assertEqual(len(self.ws.writes), writes)  # the same note is not rewritten every run

    def test_note_clears_once_fixed(self):
        self.load(self.contact(company="Later", notes="met at fest"))
        self.tick()
        self.assertIn("missing template", self.ws.row(2)["notes"])
        self.template("later", "SUBJECT: S\nB")
        self.tick()
        self.assertEqual((self.status(), self.ws.row(2)["notes"]), ("sent", "met at fest"))


class Failures(Case):
    def setUp(self):
        super().setUp()
        self.no_jitter()
        self.load(self.contact(), self.contact("b@acme.com"))

    def test_temporary_failure_backs_off_without_refund(self):
        self.sender.error = TemporaryFailure("451 later")
        self.assertEqual(self.tick(), "backoff")
        self.assertEqual(self.status(), "")
        self.assertEqual(self.state()["pending"], [])
        self.assertEqual(self.state()["limiter"]["daily"]["tokens"], 14)
        self.sender.error = None
        self.assertEqual(self.tick(MON + timedelta(minutes=29)), "waiting")
        self.assertEqual(self.tick(MON + timedelta(minutes=30)), "sent")

    def test_refused_recipient_is_bounced(self):
        self.sender.error = PermanentFailure("550 no such user", recipient_refused=True)
        self.assertEqual(self.tick(), "bounced")
        self.assertEqual(self.status(), "bounced")
        self.assertIn("550", self.ws.row(2)["notes"])

    def test_other_5xx_does_not_burn_contacts(self):
        self.sender.error = PermanentFailure("552 quota exceeded")
        self.assertEqual(self.tick(), "backoff")
        self.assertEqual(self.status(), "")
        self.assertIn("Not sent: server rejected", self.ws.row(2)["notes"])
        self.assertEqual(self.tick(), "waiting")

    def test_auth_failure_stops_every_later_tick(self):
        self.sender.error = AuthFailure("535 bad token")
        with self.assertLogs(run.log, "CRITICAL"):
            self.assertEqual(self.tick(), "auth-failed")
        self.sender.error = None
        self.assertEqual(self.tick(MON + timedelta(days=1)), "auth-failed")
        self.assertEqual((self.sender.sent, self.imap.commands, self.status()), ([], [], ""))
        # Resuming: a successful `run.py check`, even with nobody to check yet.
        run.check_replies(self.sheet(), run.Inbox(self.cfg, self.imap), MON, self.state(), self.cfg.from_email)
        self.assertEqual(self.tick(MON + timedelta(days=1)), "sent")

    def test_crash_during_send_is_never_resent(self):
        self.sender.on_send = lambda: (_ for _ in ()).throw(KeyboardInterrupt)
        with self.assertRaises(KeyboardInterrupt):
            self.tick()
        mid = self.state()["pending"][0]["message_id"]
        self.sender.on_send = None
        self.tick(MON + timedelta(minutes=5))
        row = self.ws.row(2)
        self.assertEqual((row["status"], row["message_ids"], row["sent_at"]), ("sent", mid, "2026-12-07 10:00"))
        self.assertIn("delivery unconfirmed", row["notes"])
        self.assertEqual([to for _, to in self.sender.sent], ["b@acme.com"])
        self.assertIn(mid, self.state()["originals"])

    def test_failed_sheet_write_is_recorded_later_not_resent(self):
        self.ws.fail = True
        with self.assertRaises(ConnectionError):
            self.tick()
        with self.assertRaises(ConnectionError):  # still down: nothing else may happen
            self.tick()
        self.assertEqual(len(self.sender.sent), 1)
        self.ws.fail = False
        self.tick(at("2026-12-07 20:00"))  # reconciling does not wait for the window
        row = self.ws.row(2)
        self.assertEqual((row["status"], row["notes"]), ("sent", ""))
        self.assertEqual(row["message_ids"], self.sender.sent[0][0]["Message-ID"])
        self.assertEqual(self.state()["pending"], [])

    def test_lost_answer_counts_as_sent(self):
        self.sender.error = TemporaryFailure("timeout", maybe_sent=True)
        self.assertEqual(self.tick(), "unconfirmed")
        self.assertEqual(self.status(), "sent")
        self.assertIn("unconfirmed", self.ws.row(2)["notes"])
        self.assertEqual(self.tick(), "waiting")

    def test_rows_sorted_during_send(self):
        self.sender.on_send = lambda: self.ws.cells.__setitem__(slice(1, 3), self.ws.cells[2:0:-1])
        self.tick()
        self.assertEqual((self.ws.row(3)["email"], self.status(3), self.status(2)), ("asha@acme.com", "sent", ""))

    def test_skip_typed_during_send_is_respected_and_never_resent(self):
        self.sender.on_send = lambda: self.ws.set(2, "status", "skip")
        self.tick()
        self.sender.on_send = None
        self.assertEqual((self.status(), self.ws.writes), ("skip", []))
        self.ws.set(2, "status", "")
        self.tick()
        self.assertEqual(self.status(), "sent")
        self.assertEqual([to for _, to in self.sender.sent], ["asha@acme.com", "b@acme.com"])

    def test_address_with_an_unrecorded_send_is_not_emailed_again(self):
        self.load(self.contact(), self.contact(company="Other"))  # same person in two rows
        self.sender.on_send = lambda: self.ws.set(2, "company", "Acme Labs")  # now ambiguous
        self.template("acme-labs", "SUBJECT: S\nB")
        self.template("other", "SUBJECT: S\nB")
        self.tick()
        self.assertEqual(self.tick(), "nothing to send")
        self.assertEqual((len(self.sender.sent), len(self.state()["pending"])), (1, 1))

    def test_deleted_row(self):
        self.sender.on_send = lambda: self.ws.cells.pop(1)
        self.tick()
        self.assertEqual((self.ws.row(2)["email"], self.status()), ("b@acme.com", ""))

    def test_sent_copy_failure_is_harmless(self):
        self.sender.save_copy = lambda msg: 1 / 0
        self.assertEqual(self.tick(), "sent")
        self.assertEqual(self.status(), "sent")


class SMTPSender(Case):
    def deliver(self, **replies):
        self.smtp = FakeSMTP(**replies)
        msg = build_message(self.cfg, "Asha Rao", "asha@acme.com", "Héllo " + "long subject " * 9,
                            ".dot first\n" + "wörd " * 60, MON,
                            [f"<{i}234567890.12345.12345678901234567890@iitb.ac.in>" for i in range(2)], True)
        Mailer(self.cfg, self.smtp).send(msg, "to@x.com")
        return msg

    def failure(self, kind, **replies):
        with self.assertRaises(kind) as caught:
            self.deliver(**replies)
        return caught.exception

    def test_bytes_on_the_wire(self):
        msg = self.deliver()
        calls = {c[0]: c[1:] for c in self.smtp.calls}
        self.assertEqual(calls["connect"], ("smtp-auth.iitb.ac.in", 587))
        self.assertEqual(calls["login"], ("24x0001", "token"))
        self.assertEqual((calls["mail"], calls["rcpt"]), (("24x0001@iitb.ac.in",), ("to@x.com",)))
        context = calls["starttls"][0]
        self.assertEqual((context.verify_mode, context.check_hostname, context.minimum_version),
                         (ssl.CERT_NONE, False, ssl.TLSVersion.TLSv1_2))
        self.assertTrue(self.smtp.data.endswith(b"\r\n.\r\n"))
        self.assertNotIn(b"\n", self.smtp.data.replace(b"\r\n", b""))
        self.assertIn(b"\r\n..dot first", self.smtp.data)
        self.assertIn(b"In-Reply-To: <1234567890.12345.", self.smtp.data)
        parsed = email.message_from_bytes(self.smtp.data[:-3].replace(b"\r\n..", b"\r\n."), policy=default)
        for header in ("From", "To", "Subject", "Message-ID", "References", "In-Reply-To"):
            self.assertEqual(str(parsed[header]).strip(), str(msg[header]).strip())
        self.assertEqual(parsed["From"], "Test Student <24x0001@iitb.ac.in>")
        self.assertIn("wörd wörd", parsed.get_body().get_content())
        self.assertNotIn("X-Mailer", parsed)
        self.assertNotIn("List-Unsubscribe", parsed)

    def test_typed_errors(self):
        gone = smtplib.SMTPServerDisconnected("gone")
        self.failure(AuthFailure, login=smtplib.SMTPAuthenticationError(535, b"bad"))
        self.failure(TemporaryFailure, login=smtplib.SMTPAuthenticationError(454, b"later"))
        self.failure(TemporaryFailure, connect=OSError("no network"))
        self.failure(TemporaryFailure, starttls=ssl.SSLError("handshake"))
        self.failure(TemporaryFailure, rcpt=(450, b"greylisted"))
        self.assertTrue(self.failure(PermanentFailure, rcpt=(550, b"no user")).recipient_refused)
        self.assertFalse(self.failure(PermanentFailure, mail=(550, b"sender")).recipient_refused)
        self.assertFalse(self.failure(PermanentFailure, getreply=(554, b"spam")).recipient_refused)
        self.assertFalse(self.failure(TemporaryFailure, send=gone).maybe_sent)
        self.assertFalse(self.failure(TemporaryFailure, getreply=(451, b"later")).maybe_sent)
        self.assertTrue(self.failure(TemporaryFailure, getreply=gone).maybe_sent)

    def test_copy_goes_to_sent_as_read(self):
        imap = FakeIMAP()
        Mailer(self.cfg, imap=imap).save_copy(self.deliver())
        self.assertEqual(imap.commands[-1][:3], ("append", '"Sent"', r"(\Seen)"))
