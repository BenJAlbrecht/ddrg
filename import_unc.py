"""Bring in the UNC Street Drug Analysis Lab's samples from seven states.

Usage:
    py import_unc.py                 download the lab's current files, then update the data file
    py import_unc.py --folder DIR    use files already saved in DIR, in a folder for each state (DIR/NC and so on)

For each state the lab publishes two files, refreshed daily: one row per sample, and one row per substance found in it.
North Carolina's are CC0 (public domain); the other states' are used with the lab's permission. Credit both to: UNC
Street Drug Analysis Lab, OpioidData.org. Its rows in the data file are replaced each time this runs, and rows from
other sources stay as they are. Afterwards run import_streetcheck.py, which drops samples these files also have, and
then build_site.py.
"""

import argparse
import collections
import csv
import io
import re
import urllib.request
from datetime import datetime
from pathlib import Path

import samples
from same_sample import twins

SOURCE = samples.UNC
BASE = "https://data.streetsafe.supply/datasets/"
STATES = ("NC", "MI", "NM", "NV", "OR", "TN", "WA")
FILES = ("analysis_dataset.csv", "lab_detail.csv")

# The lab's names for substances that DrugsData calls something else. Anything not here is matched by spelling, and
# a substance DrugsData never reported keeps the lab's name.
SAME = {
    "3,4-MDMA": "MDMA",
    "3-monoacetylmorphine (3-MAM)": "3-Acetylmorphine",
    "3,4-methylenedioxy-N-benzylcathinone (BMDP)": "BMDP",
    "4-Anilino-1-Boc-piperidine": "4-ANBocP",
    "6-monoacetylmorphine (6-MAM)": "6-Acetylmorphine",
    "1-(3,4-Methylenedioxyphenyl)-2-propanol": "Methylenedioxyphenyl-2-propanol",
    "2,4,5-Trimethoxyamphetamine (TMA-2)": "TMA-2",
    "2,5-Dimethoxy-4-bromoamphetamine (DOB)": "DOB",
    "3,4-methylenedioxy PCP (MDPCP)": "MDPCP",
    "3,4-Methylenedioxy-alpha-Pyrrolidinoisohexanophenone (MDPiHP)": "MDPiHP",
    "3,4-methylenedioxy-N,N-dimethylamphetamine (MDDM)": "MDDMA",
    "3-chloromethcathinone": "3-CMC",
    "3-hydroxy-PCP (3-HO-PCP)": "3-HO-PCP",
    "3-Methoxy-PCP": "3-MeO-PCP",
    "3-methoxy-2-oxo PCP": "3-MeO-2-oxo-PCP",
    "4-chloro-2,5-DMA (DOC)": "DOC",
    "4-chloromethcathinone": "4-CMC",
    "5-methoxy NiPT": "5-MeO-NiPT",
    "antipyrine": "Phenazone",
    "APB (isomer not determined)": "APB (isomer not specified)",
    "bk-MDEA": "Ethylone",
    "cinnamoylcocaine": "Methylecgonine cinnamate",
    "deoxymethoxetamine": "DMXE",
    "fluoroamphetamine (isomer not determined)": "Fluoroamphetamine (2-, 3-, or 4-)",
    "gamma-hydroxybutyrate (GHB)": "GHB",
    "MAPB (isomer not determined)": "MAPB (isomer not specified)",
    "methenolone acetate": "Metenolone acetate",
    "N,N-dipropyltryptamine (DPT)": "DPT",
    "sucrose": "Sugar",
    "t-Boc Norfentanyl": "N-Boc Norfentanyl",
    "unknown": "Unidentified",
    "α-Pyrrolidinoisohexanophenone": "alpha-PiHP",
    "1-[(2-chlorophenyl)(methylimino)methyl]cyclopentanol": "Ketamine Precursor A",
    "3-methoxy-PCE (3-MeO-PCE)": "3-MeO-PCE",
    "4-bromo-2,5-Dimethoxyamphetamine (DOB)": "DOB",
    "4-methyl-5-phenylpyrimide": "4-Methyl-5-phenylpyrimidine",
    "acetylcodeine": "6-Acetylcodeine",
    "alpha-methyl tryptamine": "AMT",
    "alpha-pyrrolidinopentiophenone (a-PVP)": "alpha-PVP",
    "bis(2,2,6,6-tetramethyl-4-piperidyl) sebacate": "BTMPS",
    "cannabidiol": "CBD",
    "chlorphenamine": "Chlorpheniramine",
    "delta-9-THC": "THC",
    "despropionyl p-fluorofentanyl": "Despropionyl-4-fluorofentanyl",
    "dextromethorphan": "DXM",
    "dimethyl sulfone (methylsulfonylmethane MSM)": "Methylsulfonylmethane",
    "ecgonine methylester (EME)": "Methylecgonine",
    "eszopiclone": "Zopiclone/Eszopiclone",
    "eutylone": "bk-EBDB",
    "fluoromethamphetamine (isomer not determined)": "Fluoromethamphetamine (2,3, or 4-fluoro)",
    "lysergic acid diethylamide (LSD)": "LSD",
    "methenolone enanthate": "Metenolone enanthate",
    "MTMP (MMMP)": "MMMP",
    "N,N-dimethylpentylone": "Dimethylpentylone",
    "N,N-dimethyltryptamine (DMT)": "DMT",
    "N-isopropylbenzylamine": "Isopropylbenzylamine",
    "N-methyltryptamine": "NMT",
    "non-specific phthalate": "Phthalates",
    "non-specific sugar": "Sugar",
    "non-specific sugars": "Sugar",
    "noramidopyrine": "4-Methylaminoantipyrine",
    "p-fluoro norfentanyl": "4-fluoro-norfentanyl",
    "p-fluoro phenethyl 4-ANPP": "4F-Phenethyl-4-ANPP",
    "p-fluoroacetyl fentanyl": "4-Fluoroacetylfentanyl",
    "p-fluorofentanyl": "4-Fluorofentanyl",
    "phencyclidine (PCP)": "PCP",
    "no compounds of interest detected": "None Detected",
    "no substances detected": "None Detected",
    "none": "None Detected",
    "not identified": "Unidentified",
    "pending identification": "Unidentified",
}
# Slips in what a sample was expected to be.
SPELLED = {"2-cb": "2C-B", "alpralam": "alprazolam", "ketmaine": "ketamine", "methampetamine": "methamphetamine", "methampheatmine": "methamphetamine", "methamphetamite": "methamphetamine", "psilocibin": "psilocybin"}
NOT_A_RESULT = {"sample damaged in transit", "sample-lab constraints"}
# What a sample looked like, named the way DrugsData names its samples ("White Powder").
FORMS = {"powder": "Powder", "crystals": "Crystals", "pill": "Pill", "fake pill": "Pill", "tar": "Tar", "plant": "Plant", "liquid": "Liquid", "paper": "Paper"}


def load(folder):
    """Every state's samples, and every substance found in them. A sample listed under two states is kept once."""
    cards, lab = {}, []
    for state in STATES:
        tables = []
        for name in FILES:
            if folder:
                text = (Path(folder) / state / name).read_text(encoding="utf-8-sig")
            else:
                with urllib.request.urlopen(f"{BASE}{state}/{name}", timeout=120) as r:
                    text = r.read().decode("utf-8-sig")
            tables.append(list(csv.DictReader(io.StringIO(text, newline=""))))
        new = {c["sampleid"]: {**c, "state": c["state"].strip() or state} for c in tables[0] if c["sampleid"] not in cards}
        cards.update(new)
        lab += [r for r in tables[1] if r["sampleid"] in new]
    return list(cards.values()), lab


def plain(name):
    return re.sub(r"[^a-z0-9]", "", name.lower())


def namer(known):
    """Turns the lab's substance names into ours. `known` counts the names already in the data."""
    spelled = {}
    for name, _ in known.most_common():
        spelled.setdefault(plain(name), name)
    seen = {"same spelling": set(), "matched by hand": set(), "new": set()}

    def name_of(raw):
        raw = raw.strip()
        if raw in SAME:
            seen["matched by hand"].add((raw, SAME[raw]))
            return SAME[raw]
        short = re.sub(r"\s*\([^)]*\)$", "", raw)  # the lab adds abbreviations: "benzoylecgonine (BZ)"
        hit = spelled.get(plain(raw)) or spelled.get(plain(short))
        if hit:
            seen["same spelling"].add((raw, hit))
            return hit
        new = short[0].upper() + short[1:]
        seen["new"].add((raw, new))
        return new

    return name_of, seen


def words(text):
    return [w.strip() for w in text.split(";") if w.strip()]


def capital(text):
    return re.sub(r"\bthc\b", "THC", text[0].upper() + text[1:])  # "delta-9-thc" is written in lower case


def day(text):
    return datetime.strptime(text, "%d%b%Y").strftime("%b %d, %Y") if text else ""


def look(card):
    form = next((FORMS[w] for w in words(card["texture"]) if w in FORMS), "")
    colors = [w for w in words(card["color"]) if w.lower() != "unknown"]
    return f"{' and '.join(colors)} {form}".strip().title().replace(" And ", " and ") if form else ""


def convert(cards, lab, known):
    name_of, seen = namer(known)
    found = collections.defaultdict(list)
    for r in lab:
        if r["substance"].strip().lower() in NOT_A_RESULT:
            continue
        amount = r["abundance"].strip()
        found[r["sampleid"]].append((name_of(r["substance"]), "" if amount in ("primary", "GCMS") else amount))  # a few rows repeat the method here
    rows = []
    for c in cards:
        if not c["date_complete"].strip() or not found[c["sampleid"]]:
            continue  # still waiting on results
        # Main substances first, then traces, each once.
        main, traces = {}, {}
        for name, amount in found[c["sampleid"]]:
            (traces if amount else main)[name] = amount
        subs = {**main, **{s: a for s, a in traces.items() if s not in main}}
        place = c["location"].strip() or c["county"].strip()
        rows.append({
            "source": SOURCE,
            "id": f"UNC-{c['sampleid']}",
            "photo_large_url": "",
            "sample_name": look(c),
            "other_names": "",
            "code": c["sampleid"],
            "sold_as": " / ".join(capital(SPELLED.get(w.lower(), w)) for w in words(c["expectedsubstance"])),
            "substances": "; ".join(subs),
            "amounts": "; ".join(subs.values()),
            "date": day(c["date_complete"]),
            "date_tested": day(c["date_complete"]),
            "location": f"{place}, {c['state']}" if place else c["state"],
            "data_source": "UNC",
        })
    rows.sort(key=lambda r: (datetime.strptime(r["date"], "%b %d, %Y"), r["id"]), reverse=True)
    return rows, seen


def on_a_flyer(rows, others):
    """Reno samples that What The Cut's reports already count: same months, sold as the same thing, same substances. Its reports give totals, so each sample there can only account for one here."""
    left = collections.Counter()
    for r in others:
        if r["source"] == samples.RENO:
            months, year, _ = r["sample_name"].split()  # "Nov/Dec 2025 report"
            first = samples.day(f"{months[:3]} 1, {year}")
            left[first, samples.day(r["date"]), plain(r["sold_as"]), frozenset(words(r["substances"]))] += 1
    both = []
    for r in rows:
        if r["location"].endswith(", NV"):
            for key in left:
                if left[key] and key[0] <= samples.day(r["date"]) <= key[1] and key[2:] == (plain(r["sold_as"]), frozenset(words(r["substances"]))):
                    left[key] -= 1
                    both.append(r)
                    break
    return both


def main():
    ap = argparse.ArgumentParser(description="Bring in the UNC Street Drug Analysis Lab's samples from seven states.")
    ap.add_argument("--folder", help="use the lab's files saved here instead of downloading them")
    args = ap.parse_args()

    others = [r for r in samples.read() if r["source"] != SOURCE]
    known = collections.Counter(s for r in others for s in words(r["substances"]))
    rows, seen = convert(*load(args.folder), known)
    drugsdata = [r for r in others if r["source"] == samples.DRUGSDATA]  # import_streetcheck.py takes care of StreetCheck's
    both = [r for r, _ in twins(rows, drugsdata, (-75, 75))] + on_a_flyer(rows, others)
    for r in both:
        print("Left out, looks like a sample we already have:", r["id"], r["sold_as"], r["substances"])
    gone = {r["id"] for r in both}
    keep = [r for r in rows if r["id"] not in gone]
    merged = samples.replace(SOURCE, keep)

    print(f"{len(rows):,} finished samples from the lab, {rows[-1]['date']} to {rows[0]['date']}; {len(both)} already here; {len(keep):,} added")
    print(f"The data file now has {len(merged):,} samples")
    for how, pairs in seen.items():
        print(f"\n{len(pairs)} substance names, {how}:")
        print("  " + "; ".join(raw if raw == ours or how == "same spelling" else f"{raw} -> {ours}" for raw, ours in sorted(pairs, key=lambda p: p[0].lower())))


if __name__ == "__main__":
    main()
