"""Bring in StreetCheck's public drug checking results.

Usage:
    py import_streetcheck.py               download the public table and merge what is new
    py import_streetcheck.py --keep FILE   also keep what was downloaded, to use again
    py import_streetcheck.py --file FILE   use a kept download instead of downloading

StreetCheck is Brandeis University's app for community drug checking programs, mostly in the Northeast. Its table of
results is public: https://streetcheck.org/Public/Results. The download asks for the same pages the table does, one at
a time with a pause between them, and keeps only the columns the table shows, plus the lab's code for the sample.
The code is used only to help recognise samples that are already here through another source.

Left out: samples with no lab result yet, police seizures, samples that are already here from another source (see
same_sample.py for how that is decided) and samples entered twice. Its rows in the data
file are replaced each time this runs, and rows from other sources stay as they are. Run build_site.py afterwards.
"""

import argparse
import calendar
import collections
import gzip
import json
import re
import time
import urllib.error
import urllib.request
from pathlib import Path

import samples
from import_unc import SAME, namer, plain, words
from same_sample import twins

SOURCE = samples.STREETCHECK
TABLE = "https://streetcheck.org/Public/Results"
PAGE = 400  # samples asked for at a time
PAUSE = 2  # seconds between pages


def ask(page):
    """One page of the public table, oldest first, cut down to its public columns."""
    body = json.dumps({
        "IncludeUser": False, "CurrentPage": page, "PageSize": PAGE, "SortBy": "createdOn", "IsAscending": True,
        "Criteria": {"Search": "", "Status": 80},
    }).encode()
    request = urllib.request.Request(TABLE, body, {"Content-Type": "application/json", "Accept-Encoding": "gzip"})
    for wait in (5, 20, 60, None):
        try:
            with urllib.request.urlopen(request, timeout=120) as reply:
                data = reply.read()
                if reply.headers.get("Content-Encoding") == "gzip":
                    data = gzip.decompress(data)
            break
        except (urllib.error.URLError, TimeoutError):
            if wait is None:
                raise
            time.sleep(wait)
    found = json.loads(data)
    rows = [{
        "id": s["id"],
        "suspected": s.get("suspected") or "",
        "found": s.get("confirmedByLaboratory") or "",
        "type": s.get("sampleType") or "",
        "month": s["createdOn"][:7],
        "state": s["formatted"].get("tenant") or "",
        "town": s.get("town") or "",
        "lab_code": s.get("laboratoryCode") or "",
    } for s in found["page"]]
    return found["filterTotal"], rows


def download():
    rows, page = {}, 1
    while True:
        total, some = ask(page)
        rows.update((r["id"], r) for r in some)
        print(f"  {len(rows):,} of {total:,}", flush=True)
        if len(some) < PAGE or len(rows) >= total:
            return list(rows.values())
        page += 1
        time.sleep(PAUSE)


# The table stores common answers as numbers. These are the page's own lists.
COMMON = {
    1: "Heroin", 2: "Fentanyl", 3: "Cocaine", 4: "Crack", 5: "Methamphetamine", 6: "Benzo", 7: "M30 Pill", 8: "Adderall",
    9: "Xylazine", 10: "Ketamine", 11: "Nitazene", 12: "Medetomidine", 100: "Lactose", 101: "Sucrose", 102: "Mannitol",
    103: "Sodium bicarbonate", 104: "Baking powder", 105: "Cellulose", 106: "Glucose", 107: "Calcium stearate",
    108: "Inositol", 109: "Methylsulfonylmethane", 110: "Sorbitol", 111: "Caffeine", 112: "Lemon peel",
    113: "Ascorbic acid", 114: "MDMA", 115: "Niacinamide", 116: "Oxycodone", 117: "Paraffin", 118: "Bupropion",
    119: "Aspirin", 120: "Acetaminophen", 121: "MDA", 122: "Codeine", 123: "Deschloroketamine", 124: "Quinine",
    125: "Tetramisole / Levamisole", 126: "Procaine", 127: "Gabapentin", 128: "O-Desmethyltramadol", 129: "Heroin",
    130: "Cocaine", 131: "Crack", 132: "Ketamine", 133: "Phenacetin", 134: "Xylazine", 135: "Tramadol", 136: "Flour",
    137: "Lidocaine", 138: "THC", 139: "Methamphetamine", 140: "Fentanyl", 141: "Dicalcium phosphate", 142: "4-ANBocP",
    143: "4-Fluorofentanyl", 144: "Etizolam", 145: "2C-B", 146: "4C-D", 147: "6-Acetylmorphine", 148: "6-Acetylcodeine",
    149: "DMT", 150: "Bromazolam", 151: "Tianeptine", 152: "4-AcO-DMT", 154: "Methylphenidate", 155: "Tetracaine",
    156: "Stearic Acid", 157: "Heroin", 158: "Water", 159: "Starch", 160: "Methadone", 161: "Ibuprofen",
    163: "Polyethylene glycol", 164: "Dimethylpentylone", 166: "Protonitazene", 167: "Diphenhydramine", 168: "alpha-PHP",
    169: "Amphetamine", 170: "4-ANPP", 171: "Creatine", 172: "Melatonin", 173: "Tropacocaine", 174: "Diazepam",
    175: "N-Pyrrolidino protonitazene", 176: "N-Pyrrolidino isotonitazene", 177: "Isotonitazene", 178: "Metonitazene",
    179: "Nitazene", 180: "Benzo", 181: "Lisdexamfetamine", 182: "N-Desethyl isotonitazene", 183: "Medetomidine",
    184: "BTMPS", 185: "Erythritol", 501: "Fentanyl", 502: "Benzo", 503: "Carfentanil", 504: "Xylazine",
    505: "Methylsulfonylmethane", 506: "Cocaine", 507: "Methamphetamine", 508: "Levamisole", 509: "Phenacetin", 510: "Heroin",
}
IN_A_SAMPLE = {"Crack": "Cocaine", "Adderall": "Amphetamine", "Benzo": "Unidentified", "Nitazene": "Unidentified", "M30 Pill": "Unidentified"}
STATES = {"Connecticut": "CT", "Maine": "ME", "Massachusetts": "MA", "Michigan": "MI", "New York": "NY", "North Carolina": "NC", "Rhode Island": "RI", "Vermont": "VT", "Washington": "WA", "Wisconsin": "WI"}

# Other spellings of substances, compared without spaces, capitals or punctuation. import_unc.py has more.
ALSO = {
    "2phenethylamine": "Phenethylamine", "aanpp": "4-ANPP", "5fluoromdmbpica": "5F-MDMB-PICA", "5methoxynipt": "5-MeO-NiPT", "mdmb5meinaca": "MDMB-5-Methyl INACA",
    "ndimethylpentylone": "Dimethylpentylone", "npropylamphetamine": "N-Propylamphetamine", "peg7": "Polyethylene glycol", "peg7mer": "Polyethylene glycol",
    "peg8": "Polyethylene glycol", "peg8mer": "Polyethylene glycol", "peg9": "Polyethylene glycol", "25dimethoxy4bromoamphetamine": "DOB", "3hydroxypcp": "3-HO-PCP", "3methoxypcp": "3-MeO-PCP",
    "3monoacetylmorphine": "3-Acetylmorphine", "34methylenedioxyamphetamine": "MDA", "4methylenedioxymethamphetamine": "MDMA",
    "4anilinobocpiperidine": "4-ANBocP", "4aniliopiperidine": "4-Anilinopiperidine", "4fluorophenethyl4anpp": "4F-Phenethyl-4-ANPP",
    "4mmc": "4-Methylmethcathinone", "3mmc": "3-Methylmethcathinone", "2mmc": "2-Methylmethcathinone",
    "5methoxynndimethyltryptamine": "5-MeO-DMT", "5ohdmt": "Bufotenine", "6monoacetylmorphine": "6-Acetylmorphine",
    "acetominophen": "Acetaminophen", "acetylcodein": "6-Acetylcodeine", "acetylsalicylicacid": "Aspirin", "acrylfetanyl": "Acrylfentanyl",
    "alphapyrrolidinohexanophenone": "alpha-PHP", "amphetaminesulfate": "Amphetamine", "apb": "APB (isomer not specified)", "aripirazole": "Aripiprazole",
    "benzolecgonine": "Benzoylecgonine", "benzoyecgonine": "Benzoylecgonine", "benzylecgonine": "Benzoylecgonine",
    "bs2266tetramethyl4piperidylsebacate": "BTMPS", "bufotenine": "Bufotenine", "butrylfentanyl": "Butyrfentanyl", "butyrlfentanyl": "Butyrfentanyl",
    "butyrylfentanyl": "Butyrfentanyl", "buyrylfentanyl": "Butyrfentanyl", "cocainehcl": "Cocaine", "delta9tetrahydrocannabinol": "THC",
    "deoxymethoxetamine": "DMXE", "despropionylorthomethylfentanyl": "Despropionyl ortho-methylfentanyl",
    "desproprionylorthomethylfentanyl": "Despropionyl ortho-methylfentanyl", "despropionylparafluorofentanyl": "Despropionyl-4-fluorofentanyl",
    "despropionylparafluorofentanyl4anilinopiperidine": "Despropionyl-4-fluorofentanyl", "diacetylmorphine": "Heroin", "diethyltoluamide": "DEET",
    "dimethylamphetamine": "N,N-Dimethylamphetamine", "dimethylsulfone": "Methylsulfonylmethane", "dimethyltryptamine": "DMT",
    "eccgoninemethylester": "Methylecgonine", "ecgoninemethylester": "Methylecgonine", "egoninemethylester": "Methylecgonine",
    "ephedrineorpseudophedrine": "Ephedrine or pseudoephedrine", "fentanylhclanalogue": "Fentanyl", "fentanylhclanalogue1": "Fentanyl",
    "fluoroamphetamine": "Fluoroamphetamine (2-, 3-, or 4-)", "herion": "Heroin", "heroinhcl": "Heroin", "levamiole": "Levamisole",
    "lisdexamphetamine": "Lisdexamfetamine", "mdma3": "MDMA", "methylenedioxymethamphetamine": "MDMA", "nethylamphetamine": "Ethylamphetamine",
    "nicotinamide": "Niacinamide", "npropionylfentanyl": "N-Propionylnorfentanyl", "nicotinine": "Nicotine", "nndiethylmtoluamide": "DEET", "nndimethyltryptamine": "DMT",
    "nphenethylnphenylprionamide": "N-phenethyl-N-phenylpropionamide", "npropylaphetamine": "N-Propylamphetamine",
    "orthomethyl4anpp": "Despropionyl ortho-methylfentanyl", "orthomethylfentany": "Ortho-methylfentanyl", "paparevine": "Papaverine",
    "paracetamol": "Acetaminophen", "parafluoro4anpp": "Despropionyl-4-fluorofentanyl", "parafluoroacetylfentanyl": "4-Fluoroacetylfentanyl",
    "parafluorofentanyl": "4-Fluorofentanyl", "parafluoronorfentanyl": "4-fluoro-norfentanyl", "parafluorophenethyl4anpp": "4F-Phenethyl-4-ANPP",
    "parafluorovalerylfentanyl": "4-Fluorovalerylfentanyl", "pavaverine": "Papaverine", "phenathyl4anpp": "Phenethyl 4-ANPP",
    "pyrrolidinoisohexanophenone": "alpha-PiHP", "quinidinequinine": "Quinine", "retalinicacid": "Ritalinic acid", "tbocnorfentanyl": "N-Boc Norfentanyl",
    "tetramethyl4piperidinol": "2,2,6,6-tetramethyl-4-piperidinol", "tetramethyl4piperinol": "2,2,6,6-tetramethyl-4-piperidinol",
    "trazadone": "Trazodone", "zopiclone": "Zopiclone/Eszopiclone",
    # Slips of the keyboard.
    "4flurofentanyl": "4-Fluorofentanyl", "4fluoufentanyl": "4-Fluorofentanyl", "4fluorofetanyl": "4-Fluorofentanyl", "4fpheneithyl4anpp": "4F-Phenethyl-4-ANPP",
    "4lidocaine": "Lidocaine", "6aceylmorphine": "6-Acetylmorphine", "6monoacetylcodeine": "6-Acetylcodeine", "acteminophen": "Acetaminophen",
    "apvp": "alpha-PVP", "bis2222tetramethyl4pipderidylsebecate": "BTMPS", "bis2266tetramethyl4piperidylsebacate": "BTMPS", "bis2266tetramethyl4piperidylsebecate": "BTMPS",
    "bocnorfentanyl": "N-Boc Norfentanyl", "cannibinol": "Cannabinol", "cbn": "Cannabinol", "despropinonylparafluorofentanyl": "Despropionyl-4-fluorofentanyl",
    "despropionylparaflurofentanyl": "Despropionyl-4-fluorofentanyl", "despropionylpfluorofentanyl": "Despropionyl-4-fluorofentanyl",
    "despropionylrfluorofentanyl": "Despropionyl-4-fluorofentanyl", "diphendydramine": "Diphenhydramine", "diphenhdyramine": "Diphenhydramine",
    "diphhenhydramine": "Diphenhydramine", "ethyl4anp": "Ethyl-4-ANPP", "iphenethyl4propionyloxypiperidine": "1-Phenethyl-4-Propionyloxypiperidine",
    "iphenethyl4propionyloxypiperridine": "1-Phenethyl-4-Propionyloxypiperidine", "lysergicaciddiethylamide": "LSD", "metandienone": "Methandrostenolone",
    "methampetamine": "Methamphetamine", "methhylecgonidine": "Methylecgonidine", "methlecgonidine": "Methylecgonidine", "methylcgonidine": "Methylecgonidine",
    "methylegondine": "Methylecgonidine", "pfluorofentanyl": "4-Fluorofentanyl", "pfluorophenethyl4anpp": "4F-Phenethyl-4-ANPP", "pheneithyl4anpp": "Phenethyl 4-ANPP",
    "phenethhyl4anpp": "Phenethyl 4-ANPP", "phhenethyl4anpp": "Phenethyl 4-ANPP", "testostroneenanthate": "Testosterone enanthate", "xylaxine": "Xylazine",
}
NOT_NAMED = re.compile(r"\(unspecified\)", re.I)  # "Research chemical (unspecified)"
NOTHING = re.compile(r"^no\b.*(substance|compound|reportable)|^none\b", re.I)
NOT_A_RESULT = re.compile(r"no testable|not tested|damaged|inconclusive|pending|^(n/?a|true|null)$|^\(", re.I)
UNKNOWN = re.compile(r"unknown|\bunk\b|^uk$|unsure|not sure|unidentified|not defined|suspect peak|mystery|ground (score|find)|no info|remember|unable|maybe|either|something|some other|unspecified$|unown|\?|don.?t know|forgot|no clue|contaminated|filtered|^(pill|cut|filler|fake|nothing/junk|junk|garbage|crap|bullshit|poison|rat poison|candy|drywall|m4|v)$", re.I)
# An unsure answer can still name a drug: "Unknown, maybe coke" keeps "Coke", and nothing else that was typed in.
NAMED = re.compile(r"\b(fent(?:anyl)?|heroin|dope|cocaine|coke|crack|meth(?:amphetamine)?|amphetamine|adderall|mdma|mda|molly|ecstasy|ketamine|lsd|xanax|oxycodone|percocet|xylazine)\b", re.I)
WRITTEN = {"2cb": "2C-B", "4mmc": "4-MMC", "dmt": "DMT", "ecstacy": "Ecstasy", "ghb": "GHB", "lsd": "LSD", "mda": "MDA", "mdma": "MDMA", "olly": "Olly", "sr17018": "SR-17018", "thc": "THC"}


def answers(text):
    """The table's lists come as text like [{"id":"2"},{"id":"99","text":"Dope"}], now and then with a stray quote in it."""
    try:
        found = json.loads(text) if text else []
    except json.JSONDecodeError:
        found = [{"id": i, "text": t.strip('"“” ')} for i, t in re.findall(r'"id":"(\d+)"(?:,"text":"(.*?)"\})?', text)]
    return [(int(x.get("id") or 99), (x.get("text") or "").strip(), str(x.get("ratio") or "").strip()) for x in found if isinstance(x, dict)]


def sold_as(row):
    said = []
    for number, text, _ in answers(row["suspected"]):
        text = re.sub(r"\s+", " ", text).strip('"“” ,.')
        name = (text or COMMON.get(number, "Unknown")) if number in (6, 11) or number not in COMMON else COMMON[number]
        unsure = UNKNOWN.search(name) or len(name) > 40
        for name in [n.lower() for n in NAMED.findall(name)] or ["Unknown"] if unsure else [name]:
            name = WRITTEN.get(plain(name)) or name[0].upper() + name[1:]
            if name not in said:
                said.append(name)
    return " / ".join([s for s in said if s != "Unknown"] or said or ["Unknown"])


def reader(name_of, known):
    """Turns one sample's lab result into our names and amounts, biggest first."""
    spelled = {**{plain(k): v for k, v in SAME.items()}, **ALSO}

    def names(number, text):
        text = re.sub(r"\s*\[(qtof|tentative)\]|\s*\(NA\)$", "", text, flags=re.I).strip()
        if not text:
            name = COMMON.get(number, "None Detected" if number == 998 else "Unidentified")
            return [IN_A_SAMPLE.get(name, name)]
        if NOTHING.search(text):
            return ["None Detected"]
        if NOT_A_RESULT.search(text) or NOT_NAMED.search(text):
            return []
        if UNKNOWN.search(text):
            return ["Unidentified"]
        short = re.sub(r"\s*\([^)]*\)?$", "", text)
        for key in (plain(text), plain(short)):
            if key in spelled:
                return [spelled[key]]
        parts = text.split() if text == "Quinine Caffeine Fentanyl" else re.split(r"\s*\+\s*|,\s+", text)
        if len(parts) > 1:
            each = [n for p in parts for n in names(99, p)]
            if all(n in known for n in each):
                return each
        return [spelled.setdefault(plain(short), name_of(text))]

    def read(row):
        found = {}
        for number, text, amount in answers(row["found"]):
            size = float(amount) if re.fullmatch(r"\d+(\.\d+)?", amount) else None
            word = "trace" if re.search(r"trace|tace", amount, re.I) else "minor" if re.search(r"minor", amount, re.I) else ""
            rank = (0, -size) if size is not None else ({"": 1, "minor": 2, "trace": 3}[word], 0)
            for name in names(number, text):
                if name not in found or rank < found[name][0]:
                    found[name] = (rank, f"{size:g}" if size is not None else word)
        if len(found) > 1:
            found.pop("None Detected", None)
        order = sorted(found, key=lambda n: found[n][0])
        return [(n, found[n][1]) for n in order]

    return read


def place(row):
    town, state = row["town"].strip(), STATES.get(row["state"], "")
    away = re.search(r"\((.+)\)", town) if town.lower().startswith("out of") else None
    if away:
        return away[1]
    if "online" in town.lower():
        return "Online"
    return f"{town}, {state}" if town and town.lower() != "unknown" else state


def convert(table, others):
    known = collections.Counter(s for r in others for s in words(r["substances"]))
    read = reader(namer(known)[0], known)
    left_out, rows, codes, repeats = collections.Counter(), [], {}, set()
    for row in table:
        result = read(row)
        code = row["lab_code"].strip().upper()
        entry = (code, row["state"], row["town"], str(result))
        if not result:
            left_out["no lab result"] += 1
        elif "seizure" in row["type"].lower():
            left_out["seized by police"] += 1
        elif code and entry in repeats:
            left_out["entered twice"] += 1
        else:
            repeats.add(entry)
            codes[f"SC-{row['id']}"] = code
            year, month = map(int, row["month"].split("-"))
            rows.append({
                "source": SOURCE,
                "id": f"SC-{row['id']}",
                "photo_large_url": "",
                "sample_name": "",
                "other_names": "",
                "code": "",
                "sold_as": sold_as(row),
                "substances": "; ".join(n for n, _ in result),
                "amounts": "; ".join(a for _, a in result) if any(a for _, a in result) else "",
                "date": f"{calendar.month_abbr[month]} {calendar.monthrange(year, month)[1]}, {year}",  # the table only gives the month
                "date_tested": "",
                "location": place(row),
                "data_source": SOURCE,
            })
    # Labs finish a sample a few weeks after StreetCheck lists it, sometimes a few months.
    pairs = twins(rows, [r for r in others if r["source"] != samples.RENO], (-60, 135), codes)
    for _, other in pairs:
        left_out[f"already here from {other['source']}"] += 1
    here = {r["id"] for r, _ in pairs}
    rows = [r for r in rows if r["id"] not in here]
    rows.sort(key=lambda r: (samples.day(r["date"]), int(r["id"][3:])), reverse=True)
    return rows, left_out, known


def main():
    ap = argparse.ArgumentParser(description="Bring in StreetCheck's public drug checking results.")
    ap.add_argument("--keep", help="also keep what was downloaded in this file")
    ap.add_argument("--file", help="use a kept download instead of downloading")
    args = ap.parse_args()
    if args.file:
        rows = json.loads(Path(args.file).read_text(encoding="utf-8"))
    else:
        rows = download()
    if args.keep:
        Path(args.keep).write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")

    others = [r for r in samples.read() if r["source"] != SOURCE]
    new, left_out, known = convert(rows, others)
    merged = samples.replace(SOURCE, new)
    print(f"{len(rows):,} samples in the public table, {len(new):,} added")
    for why, n in left_out.most_common():
        print(f"  left out, {why}: {n:,}")
    print(f"The data file now has {len(merged):,} samples")
    fresh = collections.Counter(s for r in new for s in words(r["substances"]) if s not in known)
    print("\nSubstances no other source has: " + "; ".join(f"{s} [{n}]" for s, n in sorted(fresh.items(), key=lambda x: x[0].lower())))


if __name__ == "__main__":
    main()
