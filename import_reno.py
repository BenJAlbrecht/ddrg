"""Bring in What The Cut's results from Reno, Nevada.

Usage:
    py import_reno.py

What The Cut (https://whatthecut.org) posts monthly reports as pictures, with counts instead of one line per sample.
data/what_the_cut_reports.csv is those reports typed out: one line for each group of samples that were expected to be
the same drug and had the same things in them. This turns each line into that many samples. To add a report, type its
lines at the end of that file, run this, then run build_site.py.

Reports cover a month or two and give no days, so each sample is dated the last day of its report and the page shows
only the month. A few reports count what was added without saying which samples had it; `note` marks those lines.
"""

import collections
import csv

import samples

SOURCE = samples.RENO
REPORTS = "data/what_the_cut_reports.csv"


def main():
    with (samples.ROOT / REPORTS).open(encoding="utf-8", newline="") as f:
        lines = list(csv.DictReader(f))
    rows, seen = [], collections.Counter()
    for line in lines:
        month = samples.day(line["date"])
        for _ in range(int(line["samples"])):
            seen[month] += 1
            rows.append({
                "source": SOURCE,
                "id": f"WTC-{month:%y%m}-{seen[month]:03}",
                "photo_large_url": "",
                "sample_name": f"{line['report']} report",
                "other_names": "",
                "code": "",
                "sold_as": line["sold_as"],
                "substances": line["substances"],
                "amounts": line["amounts"],
                "date": line["date"],
                "date_tested": "",
                "location": "Reno, NV",
                "data_source": SOURCE,
            })
    rows.sort(key=lambda r: (samples.day(r["date"]), r["id"]), reverse=True)
    merged = samples.replace(SOURCE, rows)
    known = {s.strip() for r in merged if r["source"] != SOURCE for s in r["substances"].split(";")}
    new = sorted({s.strip() for r in rows for s in r["substances"].split(";")} - known)
    print(f"{len(rows):,} samples from {len({line['report'] for line in lines})} reports; the data file now has {len(merged):,}")
    print("Substances no other source has:", ", ".join(new) or "none")


if __name__ == "__main__":
    main()
