"""Load and fill email templates. Anything doubtful raises TemplateError instead of rendering."""
import re


class TemplateError(Exception):
    pass


def slugify(company):
    return re.sub(r"[^a-z0-9]+", "-", company.lower()).strip("-")


def slug_for(row):
    slug = row["template"].removesuffix(".txt") or slugify(row["company"])
    if not re.fullmatch(r"[\w.-]+", slug):
        raise TemplateError(f"no usable template name (template={row['template']!r}, "
                            f"company={row['company']!r})")
    return slug


def _fill(text, row, filename):
    full_name = " ".join(row["name"].split())
    values = {"name": full_name.split(" ")[0], "full_name": full_name,
              "company": " ".join(row["company"].split())}

    def replace(match):
        key = match.group(1)
        if key not in values:
            raise TemplateError(f"unknown placeholder {{{key}}} in {filename}")
        if not values[key]:
            raise TemplateError(f"{{{key}}} is used in {filename} but the cell is empty")
        return values[key]

    if re.search(r"[{}]", re.sub(r"\{[^{}]*\}", "", text)):
        raise TemplateError(f"unmatched brace in {filename}")
    return re.sub(r"\{([^{}]*)\}", replace, text)


def _read(path):
    try:
        text = path.read_text(encoding="utf-8-sig").strip()
    except FileNotFoundError:
        raise TemplateError(f"missing template {path.name}") from None
    except UnicodeDecodeError:
        raise TemplateError(f"{path.name} is not UTF-8 text") from None
    if not text:
        raise TemplateError(f"{path.name} is empty")
    return text


def render_first(folder, row):
    """Return (subject, body) of the first email."""
    path = folder / f"{slug_for(row)}.txt"
    first_line, _, body = _read(path).partition("\n")
    label, _, subject = first_line.partition(":")
    if label.strip().upper() != "SUBJECT" or not subject.strip() or not body.strip():
        raise TemplateError(f"{path.name} needs 'SUBJECT: ...' on line 1 and a body below it")
    return _fill(subject.strip(), row, path.name), _fill(body.strip(), row, path.name)


def render_followup(folder, row, stage):
    """Return the body for stage 'followup_1' or 'followup_2'."""
    path = folder / f"{slug_for(row)}.{stage}.txt"
    if not path.exists():
        path = folder / f"_{stage}.txt"
    text = _read(path)
    if text.upper().startswith("SUBJECT:"):
        raise TemplateError(f"{path.name} must not have a SUBJECT line")
    return _fill(text, row, path.name)
