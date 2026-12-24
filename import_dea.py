"""Count the DEA's lab exhibits by drug, year and purity, for "How strong was it?".

Usage:
    py import_dea.py --file DEA_LIMS_PublicUseFile.xlsx

The DEA publishes one row for each exhibit its labs analyzed, from 2010 through 2022:
https://www.dea.gov/dea-laboratory-information-management-system-lims-data
This reads the DATA sheet of that file and writes data/dea_purity.csv: how many exhibits of each drug there were in each
year at each purity. The DEA gives purity in steps of 10 points, so "40" means 40% to 50%, and an empty purity means the
lab didn't measure it. Only these counts are kept. Run build_site.py afterwards.
"""

import argparse
import csv
import re
import zipfile
from collections import Counter
from pathlib import Path
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "data/dea_purity.csv"
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
NAMES = {"Methamphetamine": "Meth"}  # the name the site uses


def sheets(path):
    """Every sheet of an Excel file as rows of {column letter: text}. Needs nothing but Python."""
    with zipfile.ZipFile(path) as z:
        words = []
        if "xl/sharedStrings.xml" in z.namelist():
            for _, si in ElementTree.iterparse(z.open("xl/sharedStrings.xml")):
                if si.tag == NS + "si":
                    words.append("".join(t.text or "" for t in si.iter(NS + "t")))
                    si.clear()
        for name in sorted(n for n in z.namelist() if re.fullmatch(r"xl/worksheets/sheet\d+\.xml", n)):
            def rows(name=name):
                for _, row in ElementTree.iterparse(z.open(name)):
                    if row.tag != NS + "row":
                        continue
                    cells = {}
                    for c in row.iter(NS + "c"):
                        v = c.find(NS + "v")
                        text = "".join(t.text or "" for t in c.iter(NS + "t")) if v is None else words[int(v.text)] if c.get("t") == "s" else v.text
                        cells[re.match(r"[A-Z]+", c.get("r"))[0]] = (text or "").strip()
                    row.clear()
                    yield cells
            yield rows()


def main():
    ap = argparse.ArgumentParser(description="Count the DEA's exhibits by drug, year and purity.")
    ap.add_argument("--file", required=True, help="the DEA's public use file (.xlsx)")
    args = ap.parse_args()
    counts = Counter()
    for rows in sheets(args.file):
        head = next(rows, {})
        at = {name: letter for letter, name in head.items()}
        if not {"Year", "Drug Type", "Purity"} <= set(at):
            continue  # the README sheet
        for row in rows:
            year, drug, purity = (row.get(at[k], "") for k in ("Year", "Drug Type", "Purity"))
            if not year:
                continue
            step = re.match(r"(\d+)% To (\d+)%$", purity)
            if purity and not (step and int(step[2]) - int(step[1]) == 10):
                raise SystemExit(f"A purity this script doesn't know: {purity}")
            counts[NAMES.get(drug, drug), int(year), step[1] if step else ""] += 1
    if not counts:
        raise SystemExit("No sheet with Year, Drug Type and Purity in that file.")
    with OUT.open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["drug", "year", "purity", "exhibits"])
        w.writerows([*key, n] for key, n in sorted(counts.items(), key=lambda kv: (kv[0][0], kv[0][1], int(kv[0][2] or -1))))
    print(f"Counted {sum(counts.values()):,} exhibits, {sum(n for k, n in counts.items() if k[2]):,} of them with a purity.")


if __name__ == "__main__":
    main()
