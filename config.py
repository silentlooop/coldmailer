"""All settings, read from .env and validated in one place."""
import re
import ssl
from dataclasses import dataclass
from pathlib import Path

from dotenv import dotenv_values

BASE = Path(__file__).resolve().parent
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+'-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+")


class ConfigError(Exception):
    pass


@dataclass
class Config:
    ldap_id: str
    access_token: str
    sender_name: str
    spreadsheet_id: str
    sheet_tab: str
    service_account_file: Path
    resume_path: Path
    test_recipient: str = ""
    quote_original: bool = True
    sent_folder: str = "Sent"
    followup_1_days: int = 4
    followup_2_days: int = 5
    no_reply_days: int = 5
    pace_burst: int = 2
    pace_refill_seconds: int = 300
    daily_limit: int = 15
    max_new_per_company_per_day: int = 2
    templates_dir: Path = BASE / "templates"
    state_file: Path = BASE / "state.json"
    log_file: Path = BASE / "coldmailer.log"
    smtp_host: str = "smtp-auth.iitb.ac.in"
    smtp_port: int = 587
    imap_host: str = "imap.iitb.ac.in"
    imap_port: int = 993

    @property
    def from_email(self):
        return f"{self.ldap_id}@iitb.ac.in"


REQUIRED = ("LDAP_ID", "ACCESS_TOKEN", "SENDER_NAME", "SPREADSHEET_ID", "SHEET_TAB",
            "SERVICE_ACCOUNT_FILE", "RESUME_PATH")
INTEGERS = {"FOLLOWUP_1_DAYS": 0, "FOLLOWUP_2_DAYS": 0, "NO_REPLY_DAYS": 0, "PACE_BURST": 1,
            "PACE_REFILL_SECONDS": 1, "DAILY_LIMIT": 1, "MAX_NEW_PER_COMPANY_PER_DAY": 1}


def load(env_file=BASE / ".env"):
    """Build a Config, or raise ConfigError listing every problem at once."""
    if "LibreSSL" in ssl.OPENSSL_VERSION:
        raise ConfigError("This Python uses LibreSSL, which can't connect to IITB's mail servers.\n"
                          "Recreate .venv with Python from python.org or Homebrew (not /usr/bin/python3).")
    env = {k: (v or "").strip() for k, v in dotenv_values(env_file, interpolate=False).items()}
    problems = [f"{key} is missing" for key in REQUIRED if not env.get(key)]
    values = {key.lower(): env.get(key, "") for key in REQUIRED}
    for key in ("SERVICE_ACCOUNT_FILE", "RESUME_PATH"):
        path = values[key.lower()] = BASE / Path(env.get(key, "")).expanduser()
        if env.get(key) and not path.is_file():
            problems.append(f"{key}: no such file: {path}")
    for key, minimum in INTEGERS.items():
        if env.get(key):
            if env[key].isdecimal() and int(env[key]) >= minimum:
                values[key.lower()] = int(env[key])
            else:
                problems.append(f"{key} must be a whole number, at least {minimum}")
    if env.get("QUOTE_ORIGINAL"):
        if env["QUOTE_ORIGINAL"].lower() not in ("true", "false"):
            problems.append("QUOTE_ORIGINAL must be true or false")
        values["quote_original"] = env["QUOTE_ORIGINAL"].lower() == "true"
    if env.get("SENT_FOLDER"):
        values["sent_folder"] = env["SENT_FOLDER"]
    if env.get("TEST_RECIPIENT"):
        values["test_recipient"] = env["TEST_RECIPIENT"]
        if not EMAIL_RE.fullmatch(env["TEST_RECIPIENT"]):
            problems.append("TEST_RECIPIENT is not a valid email address")
    if problems:
        raise ConfigError(f"Fix these settings in {env_file}:\n  - " + "\n  - ".join(problems))
    return Config(**values)
