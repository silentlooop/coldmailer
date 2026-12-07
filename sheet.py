"""Google Sheet access. Every write re-reads the tab first to find where the row is now."""
from dataclasses import dataclass

import gspread
from gspread.utils import rowcol_to_a1

COLUMNS = ("name", "email", "company", "template", "status", "sent_at", "followup_1_at",
           "followup_2_at", "replied_at", "message_ids", "notes")
NOT_SENT = "Not sent: "  # notes with this prefix are replaced, and removed once the email goes out


class RowChanged(Exception):
    """The row was moved, deleted or edited by hand, so it was not written to."""


@dataclass
class Row:
    number: int
    data: dict

    def __getitem__(self, column):
        return self.data.get(column, "").strip()

    @property
    def email(self):
        return self["email"].lower()

    @property
    def status(self):
        return self["status"].lower() or "queued"

    @property
    def ids(self):
        return self["message_ids"].split()


def open_sheet(cfg, dry_run=False):
    client = gspread.service_account(filename=str(cfg.service_account_file))
    client.set_timeout(30)
    tab = client.open_by_key(cfg.spreadsheet_id).worksheet(cfg.sheet_tab)
    return Sheet(tab, f"{cfg.spreadsheet_id}/{cfg.sheet_tab}", dry_run)


class Sheet:
    def __init__(self, worksheet, scope, dry_run=False):
        self.ws, self.scope, self.dry_run = worksheet, scope, dry_run
        self.columns = {}      # column name -> 1-based position, refreshed on every read
        self.dry_writes = {}   # row number -> fields a dry run would have written

    def rows(self):
        values = self.ws.get_all_values() or [[]]
        header = [h.strip().lower() for h in values[0]]
        self.columns = {h: i for i, h in reversed(list(enumerate(header, 1))) if h}
        missing = [c for c in COLUMNS if c not in self.columns]
        if missing and not self.dry_run:
            self._add_columns(missing, max(len(r) for r in values))
        rows = []
        for number, cells in enumerate(values[1:], 2):
            data = {c: cells[i - 1] for c, i in self.columns.items() if i <= len(cells)}
            rows.append(Row(number, {**data, **self.dry_writes.get(number, {})}))
        return [r for r in rows if r.email]

    def _add_columns(self, names, width):
        if width + len(names) > self.ws.col_count:
            self.ws.add_cols(width + len(names) - self.ws.col_count)
        self.columns.update({name: width + i for i, name in enumerate(names, 1)})
        self._write(1, {name: name for name in names})

    def _write(self, number, fields):
        self.ws.batch_update([{"range": rowcol_to_a1(number, self.columns[c]), "values": [[v]]}
                              for c, v in fields.items()], value_input_option="RAW")

    def _locate(self, row):
        same = [r for r in self.rows() if r.email == row.email and r.ids == row.ids]
        if len(same) > 1:
            same = [r for r in same if r["company"] == row["company"]]
        same.sort(key=lambda r: r.number != row.number)  # prefer the original position
        if not same or same[0].status != row.status:
            raise RowChanged(f"row {row.number} ({row.email}) was moved or edited; left alone")
        return same[0]

    def update(self, row, note="", **fields):
        """Write fields to the row in one call. `note` is added to the notes already there."""
        current = self._locate(row)
        note = " ".join(note.replace("|", "/").split())
        parts = [p for p in current["notes"].split(" | ") if p]
        if "status" in fields or note.startswith(NOT_SENT):
            parts = [p for p in parts if not p.startswith(NOT_SENT)]
        if note and note not in parts:
            parts.append(note)
        if " | ".join(parts) != current["notes"]:
            fields["notes"] = " | ".join(parts)
        if fields and self.dry_run:
            self.dry_writes.setdefault(current.number, {}).update(fields)
        elif fields:
            self._write(current.number, fields)
        row.number = current.number
        row.data.update(fields)
