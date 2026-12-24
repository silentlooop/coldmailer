import contextlib
import io
from datetime import timedelta
from unittest import mock

import config
import run
from inbox import Inbox
from sheet import COLUMNS, Sheet
from tests.fakes import MON, Case, FakeWorksheet, at

OURS = "<m1@iitb.ac.in>"


class SheetColumns(Case):
    def test_any_order_other_columns_kept_missing_created(self):
        self.ws = FakeWorksheet([{"Company": "Acme", "phone": "123", "Email": "asha@acme.com", "name": "Asha"}],
                                header=("Company", "phone", "Email", "name"))
        self.tick()
        row = self.ws.row(2)
        self.assertEqual((row["status"], row["phone"], row["Company"]), ("sent", "123", "Acme"))
        self.assertEqual(set(h.lower() for h in self.ws.cells[0]), {*COLUMNS, "phone"})

    def test_empty_tab_gets_headers(self):
        self.ws = FakeWorksheet(header=())
        self.assertEqual(Sheet(self.ws, "s").rows(), [])
        self.assertEqual(self.ws.cells[0], list(COLUMNS))


class DryRun(Case):
    def test_tick_changes_nothing(self):
        self.ws = FakeWorksheet([self.contact()], header=("name", "email", "company"))
        self.assertEqual(self.tick(dry_run=True), "dry-run")
        self.assertEqual((self.ws.writes, self.ws.cells[0], self.sender.sent, self.sender.copies),
                         ([], ["name", "email", "company"], [], []))
        self.assertFalse(self.cfg.state_file.exists())

    def test_reply_found_in_dry_run_stops_followup_there_too(self):
        self.load(self.sent_contact(mid=OURS))
        self.reply(at("2026-12-08 10:00"), refs=OURS)
        self.assertEqual(self.tick(at("2026-12-11 10:00"), dry_run=True), "nothing to send")
        self.assertEqual((self.ws.writes, self.status()), ([], "sent"))


class Commands(Case):
    def main(self, *argv):
        out = io.StringIO()
        with mock.patch("config.load", return_value=self.cfg), \
                mock.patch("run.open_sheet", lambda cfg, dry: self.sheet(dry)), \
                mock.patch("run.Inbox", lambda cfg: Inbox(cfg, self.imap)), \
                mock.patch("run.Mailer", lambda cfg: self.sender), \
                mock.patch("timing.now_ist", return_value=MON), \
                contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
            code = run.main(list(argv))
        for handler in run.log.handlers:
            handler.close()
        run.log.handlers = []
        return code, out.getvalue()

    def test_tick_logs_row_and_result(self):
        self.load(self.contact())
        self.assertEqual(self.main("tick")[0], 0)
        self.assertEqual(self.status(), "sent")
        self.assertRegex(self.cfg.log_file.read_text(),
                         r"^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d \| sent \| row 2 \| asha@acme.com \| sent\n$")

    def test_preview(self):
        self.load(self.contact(), self.sent_contact(mid=OURS), self.contact(status="skip"))
        code, out = self.main("preview", "2")
        for text in ("To: Asha Rao <asha@acme.com>", "Subject: Intern at Acme", "Hi Asha,", "[attached: resume.pdf]"):
            self.assertIn(text, out)
        self.assertIn(f"In-Reply-To: {OURS}", self.main("preview", "3")[1])
        self.assertIn("no email to send", self.main("preview", "4")[1])
        self.assertIn("no contact", self.main("preview", "9")[1])
        self.assertEqual((self.sender.sent, self.ws.writes, self.cfg.state_file.exists()), ([], [], False))

    def test_status(self):
        self.load(self.contact(), self.sent_contact(mid=OURS))
        self.state(backoff_until="2026-12-07T10:20:00+05:30")
        out = self.main("status")[1]
        for text in ("queued       1", "Sent today:   1", "2.00 of 2", "15 of 15", "until 2026-12-07 10:20",
                     "Next send:    2026-12-07 10:20"):
            self.assertIn(text, out)
        self.state(auth_failed={"at": "2026-12-07 09:40", "reason": "535"})
        self.assertIn("STOPPED since 2026-12-07 09:40: 535", self.main("status")[1])

    def test_check_scans_and_clears_auth_stop_unless_dry(self):
        self.load(self.sent_contact(mid=OURS))
        self.state(auth_failed={"at": "x", "reason": "y"})
        self.reply(MON, refs=OURS)
        self.main("check", "--dry-run")
        self.assertIn("auth_failed", self.state())
        self.assertEqual((self.status(), self.main("--dry-run", "check")[0]), ("sent", 0))
        self.assertEqual(self.main("check")[0], 0)
        self.assertEqual(self.status(), "replied")
        self.assertNotIn("auth_failed", self.state())

    def test_network_error_is_one_log_line(self):
        self.load(self.contact())
        self.ws.fail = True
        self.assertEqual(self.main("tick")[0], 1)
        self.assertIn("tick failed | - | - | ConnectionError: sheet down", self.cfg.log_file.read_text())


class SendAll(Case):
    """`send` repeats tick, sleeping through the pacing on a fake clock."""

    def send_all(self, start=MON, stop_after=None):
        clock, waits, case = [start], [], self

        class Stop:
            def is_set(self):
                return stop_after is not None and len(case.sender.sent) >= stop_after

            def wait(self, seconds):
                waits.append(seconds)
                clock[0] += timedelta(seconds=seconds)

        self.no_jitter()
        with mock.patch("timing.now_ist", lambda: clock[0]):
            result = run.send_all(self.sheet(), self.sender, Inbox(self.cfg, self.imap), self.cfg,
                                  Stop(), lambda *_: None)
        return (*result, waits)

    def contacts(self, count):
        self.load(*[self.contact(email=f"p{i}@c{i}.com", company=f"C{i}", template="acme")
                    for i in range(count)])

    def test_sends_all_queued_at_the_bot_pace(self):
        self.contacts(4)
        sent, why, waits = self.send_all()
        self.assertEqual((sent, why, len(self.sender.sent)), (4, "Nothing left to send.", 4))
        self.assertGreaterEqual(sum(waits), 2 * self.cfg.pace_refill_seconds - 1)

    def test_stops_at_the_daily_limit(self):
        self.cfg.daily_limit = 3
        self.contacts(5)
        sent, why, _ = self.send_all()
        self.assertEqual((sent, why), (3, "Today's limit or send window is used up."))

    def test_does_nothing_outside_the_window(self):
        self.contacts(1)
        sent, why, _ = self.send_all(at("2026-12-12 10:00"))  # a Saturday
        self.assertEqual((sent, self.sender.sent), (0, []))
        self.assertIn("opens 2026-12-14 09:30", why)

    def test_stop_ends_it(self):
        self.contacts(4)
        sent, why, _ = self.send_all(stop_after=1)
        self.assertEqual((sent, why), (1, "Stopped."))


class Settings(Case):
    def env(self, **changes):
        (self.dir / "sa.json").touch()
        base = {"LDAP_ID": "x", "ACCESS_TOKEN": "'a#b$c'", "SENDER_NAME": "Me", "SPREADSHEET_ID": "s",
                "SHEET_TAB": "t", "SERVICE_ACCOUNT_FILE": self.dir / "sa.json",
                "RESUME_PATH": self.dir / "resume.pdf", **changes}
        (self.dir / ".env").write_text("".join(f"{k}={v}\n" for k, v in base.items()))
        return config.load(self.dir / ".env")

    def test_libressl_python_is_rejected_up_front(self):
        with mock.patch("config.ssl.OPENSSL_VERSION", "LibreSSL 2.8.3"), \
                self.assertRaisesRegex(config.ConfigError, "LibreSSL"):
            self.env()

    def test_defaults_and_overrides(self):
        cfg = self.env(DAILY_LIMIT=25, QUOTE_ORIGINAL="false", FOLLOWUP_1_DAYS=0)
        self.assertEqual((cfg.daily_limit, cfg.quote_original, cfg.followup_1_days, cfg.pace_burst,
                          cfg.access_token), (25, False, 0, 2, "a#b$c"))

    def test_all_problems_reported_together(self):
        with self.assertRaises(config.ConfigError) as caught:
            self.env(LDAP_ID="", RESUME_PATH="/nope.pdf", DAILY_LIMIT="lots", TEST_RECIPIENT="me")
        for text in ("LDAP_ID is missing", "/nope.pdf", "DAILY_LIMIT must", "TEST_RECIPIENT is not"):
            self.assertIn(text, str(caught.exception))
