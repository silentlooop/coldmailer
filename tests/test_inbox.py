import imaplib
from datetime import timedelta

from tests.fakes import MON, Case, at, searches

TUE, FRI = at("2026-12-08 11:00"), at("2026-12-11 10:00")
OURS = "<m1@iitb.ac.in>"


class Replies(Case):
    def setUp(self):
        super().setUp()
        self.no_jitter()
        self.load(self.sent_contact(mid=OURS))

    def test_reply_by_references_from_a_colleague(self):
        self.reply(TUE, "boss@elsewhere.com", refs=f"<x@y> {OURS}", subject="=?utf-8?q?Re=3A_Caf=C3=A9?=")
        self.tick(TUE)
        row = self.ws.row(2)
        self.assertEqual((row["status"], row["replied_at"]), ("replied", "2026-12-08 11:00"))
        self.assertEqual(row["notes"], "Reply from boss@elsewhere.com: Re: Café")

    def test_already_read_reply_and_mailbox_left_untouched(self):
        self.reply(TUE, refs=OURS, flags=r"\Seen")
        self.reply(TUE, "mailer-daemon@x.com", body="unrelated")
        self.tick(TUE)
        self.assertEqual(self.status(), "replied")
        self.assertIn(("select", "INBOX", True), self.imap.commands)
        for command in self.imap.commands:
            self.assertIn(command[0], ("login", "select", "SEARCH", "FETCH"))
            self.assertNotIn("UNSEEN", command)
            if command[0] == "FETCH":
                self.assertIn("BODY.PEEK[", command[2])

    def test_reply_by_address_must_arrive_after_sent_at(self):
        self.reply(MON - timedelta(hours=2), subject="Unrelated, same day")
        self.tick(TUE)
        self.assertEqual(self.status(), "sent")
        self.reply(TUE, "ASHA@acme.com", subject="Fresh thread")
        self.tick(TUE + timedelta(minutes=10))
        self.assertEqual(self.status(), "replied")

    def test_no_reply_row_can_still_become_replied(self):
        self.load(self.sent_contact(mid=OURS, status="no_reply"),
                  self.sent_contact("2027-01-04 10:00", "<other@x>", email="b@acme.com"))
        self.reply(at("2026-12-20 10:00"), refs=OURS)  # older than the only other active row
        self.tick(at("2027-01-04 11:00"))
        self.assertEqual((self.status(2), self.status(3)), ("replied", "sent"))

    def test_auto_replies_only_add_a_note(self):
        for extra in ({"headers": {"Auto-Submitted": "auto-replied"}}, {"headers": {"X-Autoreply": "yes"}},
                      {"subject": "Automatic reply: Intern"}, {"subject": "Out of Office"},
                      {"headers": {"Precedence": "auto_reply"}}):
            with self.subTest(extra):
                self.load(self.sent_contact(mid=OURS))
                self.imap.messages, self.sender.sent = {}, []
                self.cfg.state_file.unlink(missing_ok=True)
                self.reply(TUE, refs=OURS, **extra)
                self.tick(TUE)
                self.assertEqual(self.status(), "sent")
                self.assertIn("Auto-reply from asha@acme.com", self.ws.row(2)["notes"])
                self.assertEqual(self.tick(FRI), "sent")  # follow-up still goes out

    def test_auto_submitted_no_is_a_real_reply(self):
        self.reply(TUE, refs=OURS, headers={"Auto-Submitted": "no"})
        self.tick(TUE)
        self.assertEqual(self.status(), "replied")

    def test_threaded_reply_with_bulk_precedence_is_a_real_reply(self):
        for value in ("bulk", "junk"):
            with self.subTest(value):
                self.load(self.sent_contact(mid=OURS))
                self.imap.messages = {}
                self.cfg.state_file.unlink(missing_ok=True)
                self.reply(TUE, refs=OURS, headers={"Precedence": value})
                self.tick(TUE)
                self.assertEqual(self.status(), "replied")

    def test_own_messages_are_ignored(self):
        self.reply(TUE, self.cfg.from_email, refs=OURS)
        self.tick(TUE)
        self.assertEqual(self.status(), "sent")

    def test_bounces(self):
        for sender, subject, body, expected in [
                ("MAILER-DAEMON@iitb.ac.in", "failure", f"Message-ID: {OURS}", "bounced"),
                ("postmaster@acme.com", "Undeliverable: Intern", "To: <asha@acme.com> unknown", "bounced"),
                ("x@relay.com", "Delivery Status Notification (Failure)", "asha@acme.com", "bounced"),
                ("postmaster@acme.com", "Undeliverable: hi", "natasha@acme.com asha@acme.com.au", "sent"),
                ("mailer-daemon@x.com", "Warning", f"Action: delayed\r\n{OURS}", "sent")]:
            with self.subTest(body):
                self.load(self.sent_contact(mid=OURS))
                self.imap.messages = {}
                self.cfg.state_file.unlink(missing_ok=True)
                self.reply(TUE, sender, subject=subject, body=body)
                self.tick(TUE)
                self.assertEqual(self.status(), expected)

    def test_base64_bounce_body(self):
        self.reply(TUE, "mailer-daemon@x.com", headers={"Content-Transfer-Encoding": "base64"},
                   body="Zm9yIGFzaGFAYWNtZS5jb20gZmFpbGVk")  # "for asha@acme.com failed"
        self.tick(TUE)
        self.assertEqual(self.status(), "bounced")


class Checking(Case):
    def setUp(self):
        super().setUp()
        self.no_jitter()
        self.load(self.sent_contact(mid=OURS))

    def test_check_right_before_followup_stops_it(self):
        self.state(last_check=(FRI - timedelta(minutes=1)).isoformat())  # "recent" must not matter
        self.reply(FRI - timedelta(seconds=30), refs=OURS)
        self.assertEqual(self.tick(FRI), "nothing to send")
        self.assertEqual((self.status(), self.sender.sent), ("replied", []))

    def test_failed_check_blocks_followups_but_not_new_email(self):
        self.imap.error = OSError("imap down")
        self.assertEqual(self.tick(FRI), "nothing to send")
        self.load(self.sent_contact(mid=OURS), self.contact("new@acme.com"))
        self.assertEqual(self.tick(FRI), "sent")
        self.assertEqual([to for _, to in self.sender.sent], ["new@acme.com"])

    def test_at_most_every_ten_minutes(self):
        for minute in (0, 3, 6, 9, 12):
            self.tick(TUE + timedelta(minutes=minute))
        self.assertEqual(len(searches(self.imap.commands)), 2)

    def test_processed_uids_are_not_fetched_again_until_uidvalidity_changes(self):
        self.reply(TUE, "stranger@x.com")
        def fetches():
            return sum(c[0] == "FETCH" for c in self.imap.commands)
        self.tick(TUE)
        self.tick(TUE + timedelta(minutes=10))
        self.assertEqual(fetches(), 1)
        self.imap.validity = b"8"
        self.tick(TUE + timedelta(minutes=20))
        self.assertEqual(fetches(), 2)

    def test_uid_not_processed_until_sheet_update_succeeds(self):
        self.reply(TUE, refs=OURS)
        self.ws.fail = True
        with self.assertRaises(ConnectionError):
            self.tick(TUE)
        self.assertEqual(self.state()["inbox"]["uids"], [])
        self.ws.fail = False
        self.tick(TUE)
        self.assertEqual((self.status(), self.state()["inbox"]["uids"]), ("replied", [1]))

    def test_imap_auth_failure_stops_sending(self):
        self.imap.login_error = imaplib.IMAP4.error("[AUTHENTICATIONFAILED] no")
        self.assertEqual(self.tick(FRI), "auth-failed")
        self.imap.login_error = None
        self.assertEqual(self.tick(FRI), "auth-failed")
        self.assertEqual(self.imap.commands.count(("login",)), 1)
