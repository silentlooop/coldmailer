"""state.json, always written atomically, plus the lock that prevents overlapping runs."""
import fcntl
import json
import os
from contextlib import contextmanager
from pathlib import Path


class State(dict):
    """A dict backed by a JSON file. With readonly=True (dry runs), save() does nothing."""

    def __init__(self, path, readonly=False):
        self.path, self.readonly = Path(path), readonly
        # A corrupt file raises on purpose: starting fresh could forget an unrecorded send.
        super().__init__(json.loads(self.path.read_text()) if self.path.exists() else {})
        self.setdefault("pending", [])    # sends not yet recorded in the sheet
        self.setdefault("originals", {})  # first Message-ID -> subject/body/time as actually sent

    def save(self):
        if self.readonly:
            return
        tmp = self.path.with_name(self.path.name + ".tmp")
        with open(tmp, "w") as f:
            json.dump(self, f, indent=1)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, self.path)


@contextmanager
def file_lock(path):
    """Yield True if we got the lock, False if another run holds it."""
    with open(path, "w") as f:
        try:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            yield False
        else:
            yield True
