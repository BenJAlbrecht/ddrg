"""Build the static GitHub Pages site from src/ and the full data.

Usage:
    py build_site.py                    count the samples in data/ and rebuild
    py build_site.py --data new.csv     swap in a new DrugsData.org export first, then rebuild

The full data stays on this computer: it isn't part of the project, and the page only gets data/counts.json, which this
makes from it with Node.js. Without the full data the counts stay as they are, so words and looks can still be changed.

Reads   data/drugsdata_all.csv   the full data, if it is here
        data/dea_purity.csv      the DEA's exhibits by drug, year and purity (see import_dea.py)
        src/copy.json            every word on the page
        src/*.html               the page, in order: nav, top, explore, bottom ({{hero.title}} pulls from copy.json)
        src/*.js, site.css       scripts and styles
Writes  data/counts.json, index.html, assets/site.css, assets/site.js
"""

import argparse
import csv
import hashlib
import html
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

import samples

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
COUNTS = "data/counts.json"
DEA = "data/dea_purity.csv"  # made by import_dea.py
STRENGTH = ["Cocaine", "Heroin", "Fentanyl", "Meth"]  # the drugs in "How strong was it?", in this order
VENDOR = ["d3.min.js"]
SCRIPTS = ["runtime.js", "counts.js", "shared.js", "opening.js", "light.js", "story.js", "strength.js", "explore.js"]  # calcs.js only runs here

RUNTIME_CONFIG = {
    # Data a calc can name in `inputs`, fetched relative to index.html.
    "sources": {"counts": COUNTS},
    # Filter params and their defaults. dash.params() always returns these keys.
    "defaults": {"region": "", "place": "", "category": "", "substance": "", "year_from": "", "year_to": "", "source": ""},
}

# Three pills: the drug alone, the drug plus something else, something else entirely.
FAVICON = (
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E"
    "%3Crect width='32' height='32' rx='7' fill='%2308080b'/%3E%3Ccircle cx='10' cy='10' r='6' fill='%23c6ff1a'/%3E"
    "%3Ccircle cx='22' cy='10' r='6' fill='%232f9dff'/%3E"
    "%3Ccircle cx='16' cy='22.5' r='6' fill='%23ff3d86'/%3E%3C/svg%3E"
)


def read(name):
    return (SRC / name).read_text(encoding="utf-8")


def version(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()[:10]


def versioned(path: str) -> str:
    """Link a local file with a hash of its contents.

    GitHub Pages lets browsers reuse files for 10 minutes, so without this a visitor can get a
    new page with an old stylesheet or script. A changed file gets a new address.
    """
    return f"{path}?v={version((ROOT / path).read_bytes())}"


def look_up(copy, key):
    value = copy
    for part in key.split("."):
        value = value[int(part)] if isinstance(value, list) else value[part]
    return value


def strength(parts):
    """Add the DEA's exhibits to the counts: for each drug and year, how many were at each purity, weakest first."""
    with (ROOT / DEA).open(encoding="utf-8", newline="") as f:
        rows = [{**r, "year": int(r["year"]), "exhibits": int(r["exhibits"])} for r in csv.DictReader(f)]
    measured = [r for r in rows if r["purity"]]
    by = {}
    for r in measured:
        if r["drug"] in STRENGTH:
            by.setdefault((STRENGTH.index(r["drug"]), r["year"]), [0] * 10)[int(r["purity"]) // 10] += r["exhibits"]
    parts["strength"] = {"drugs": STRENGTH, "rows": [[drug, year, *steps] for (drug, year), steps in sorted(by.items())]}
    parts["facts"] |= {
        "dea_total": f"{sum(r['exhibits'] for r in rows):,}", "dea_measured": f"{sum(r['exhibits'] for r in measured):,}",
        "dea_from": str(min(r["year"] for r in rows)), "dea_to": str(max(r["year"] for r in rows)),
    }


def count(args):
    """Count the samples and write data/counts.json. Returns the facts for the words."""
    if args.data:
        samples.replace(samples.DRUGSDATA, [r for r in samples.read(args.data) if r["source"] == samples.DRUGSDATA])
    data, out = ROOT / samples.DATA_FILE, ROOT / COUNTS
    if not data.exists():
        print("The full data isn't on this computer, so the counts stay as they are.")
        parts = json.loads(out.read_text(encoding="utf-8"))
    else:
        node = shutil.which("node")
        if not node:
            sys.exit("Node.js counts the samples, and it isn't on this computer. Install it from https://nodejs.org and run this again.")
        made = subprocess.run([node, str(SRC / "make-counts.js"), str(data)], capture_output=True, text=True, encoding="utf-8")
        if made.returncode:
            sys.exit(f"Counting the samples failed:\n{made.stderr}")
        parts = json.loads(made.stdout)
    strength(parts)
    lines = (f"{json.dumps(k)}:{json.dumps(v, ensure_ascii=False, separators=(',', ':'))}" for k, v in parts.items())
    out.write_text("{\n" + ",\n".join(lines) + "\n}\n", encoding="utf-8", newline="\n")
    return parts["facts"]


def put(text, facts):
    for key, value in facts.items():
        text = text.replace("{" + key + "}", value)
    return text


def fill(template, copy, facts):
    """Swap {{key}} for its text in copy.json, with the facts filled in."""
    def swap(m):
        try:
            value = look_up(copy, m.group(1))
        except (KeyError, IndexError, ValueError):
            sys.exit(f"copy.json has no text for {m.group(1)}")
        if isinstance(value, list):
            value = "\n".join(f"<li>{v}</li>" for v in value)
        return put(value, facts)
    return re.sub(r"\{\{([\w.]+)\}\}", swap, template)


def main():
    ap = argparse.ArgumentParser(description="Build the static dashboard site.")
    ap.add_argument("--data", help="a new DrugsData.org export to publish; rows from other sources stay")
    args = ap.parse_args()
    facts = count(args)
    copy = {k: v for k, v in json.loads(read("copy.json")).items() if not k.startswith("_")}

    config = {**RUNTIME_CONFIG, "sources": {k: versioned(u) for k, u in RUNTIME_CONFIG["sources"].items()}}
    js = "\n".join(read(name) for name in SCRIPTS).replace("__CONFIG__", json.dumps(config, ensure_ascii=False))
    (ROOT / "assets/site.js").write_text(js, encoding="utf-8", newline="\n")
    (ROOT / "assets/site.css").write_text(read("site.css"), encoding="utf-8", newline="\n")

    words = json.dumps(copy, ensure_ascii=False).replace("</", "<\\/")
    page = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>{html.escape(put(copy["meta"]["title"], facts), quote=False)}</title>
<meta name="description" content="{html.escape(put(copy["meta"]["description"], facts))}">
<link rel="icon" href="{FAVICON}">
<link rel="preload" href="assets/vendor/archivo.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="{versioned(COUNTS)}" as="fetch" crossorigin>
<link rel="stylesheet" href="{versioned("assets/site.css")}">
</head>
<body class="site">
{fill(read("nav.html"), copy, facts).rstrip()}
<main>
{fill(read("top.html"), copy, facts).rstrip()}

{fill(read("explore.html"), copy, facts).rstrip()}

{fill(read("bottom.html"), copy, facts).rstrip()}
</main>
<footer class="foot"><p class="wrap">{copy["footer"]}</p></footer>
<script>window.COPY = {words};</script>
{chr(10).join(f'<script src="{versioned("assets/vendor/" + name)}"></script>' for name in VENDOR)}
<script src="{versioned("assets/site.js")}"></script>
</body>
</html>
"""
    (ROOT / "index.html").write_text(page, encoding="utf-8", newline="\n")
    print(f"Built index.html with {facts['total']} results.")


if __name__ == "__main__":
    main()
