"""The data file: one row per sample, from every source. Shared by build_site.py and the import scripts.

`source` says which public dataset a row came from (DrugsData.org, UNC Street Drug Analysis Lab, What The Cut, StreetCheck).
`data_source` says which testing service or lab did the test, as that dataset reports it.
"""

import csv
import io
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA_FILE = "data/drugsdata_all.csv"
DRUGSDATA = "DrugsData.org"
UNC = "UNC Street Drug Analysis Lab"
RENO = "What The Cut"
STREETCHECK = "StreetCheck"
COLUMNS = ["source", "id", "photo_large_url", "sample_name", "other_names", "code", "sold_as", "substances", "amounts", "date", "date_tested", "location", "data_source"]


def day(text):
    return datetime.strptime(text, "%b %d, %Y")


def read(path=None, source=None):
    """Rows as dicts, every cell kept as text. A file with no source column is a plain DrugsData.org export."""
    with Path(path or ROOT / DATA_FILE).open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    for row in rows:
        row.setdefault("source", source or DRUGSDATA)
    return rows


def write(rows, path=None):
    out = io.StringIO()
    w = csv.DictWriter(out, COLUMNS, lineterminator="\r\n")
    w.writeheader()
    w.writerows(rows)
    Path(path or ROOT / DATA_FILE).write_bytes(out.getvalue().encode("utf-8"))


def replace(source, new_rows):
    """Swap every row of one source for new ones. Rows from other sources stay exactly as they are."""
    rows = read()
    first = next((i for i, r in enumerate(rows) if r["source"] == source), len(rows))
    others = [r for r in rows if r["source"] != source]
    at = sum(1 for r in rows[:first] if r["source"] != source)
    merged = others[:at] + new_rows + others[at:]
    ids = [r["id"] for r in merged]
    if len(set(ids)) != len(ids):
        raise SystemExit("Two samples have the same id")
    write(merged)
    return merged
