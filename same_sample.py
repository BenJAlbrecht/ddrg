"""Which samples are the same one, listed by two sources. Used by the import scripts, so nothing is counted twice.

The standard is the whole record, not its id, because every lab numbers and names samples its own way. Two records are
one sample when the lab found the same substances, in the same amounts where both give them, and the place, the time and
what it was sold as line up too.

Those last three get typed in by different people, so one of them may be off if the amounts match on three or more
substances, and one or two if the lab's code for the sample matches as well. A matching code is never enough by itself:
about 1 in 100 points to a different sample. Each record can only be the twin of one other.
"""

import collections
import re
from datetime import datetime

# Fillers and lab notes. One source lists them and the next may not.
SKIP = {"Cellulose", "Inositol", "Lactose", "Mannitol", "None Detected", "Not Tested", "Palmitic Acid", "Stearic Acid", "Sugar", "Synthesis Byproduct(s)", "Unidentified"}
# Names for the same drug. "Dope" can be either of the first two.
DRUGS = {
    "fentanyl": r"fent|fetty|dope|down", "heroin": r"heroin|dope|boy|down|\btar\b", "cocaine": r"cocaine|coke|crack|\brock\b",
    "meth": r"\bmeth\b|methamph|crystal|\bice\b", "mdma": r"mdma|molly|ecstasy|\bx\b", "ketamine": r"ketamine|\bket\b|special k",
    "benzo": r"benzo|xanax|\bbars?\b|azolam|azepam|klonopin|valium", "oxycodone": r"m30|\bperc|oxy", "xylazine": r"xylazine|tranq|medetomidine",
    "amphetamine": r"adderall|\bamphetamine|speed", "steroid": r"steroid|testosterone|enanthate|cypionate|dbol|nandrolone|drostanolone",
}


# Two names for one substance, where sources differ.
ONE_NAME = [(r"misole", "Levamisole"), (r"metamizole|4-methylaminoantipyrine", "Metamizole")]


def words(text):
    return [w.strip() for w in text.split(";") if w.strip()]


def one_name(word):
    return next((name for pattern, name in ONE_NAME if re.search(pattern, word, re.I)), word)


class Record:
    def __init__(self, row, code=None):
        self.row = row
        listed = [one_name(w) for w in words(row["substances"])]
        self.found = frozenset(listed) - SKIP
        amounts = [a.strip().lower().replace(",", "") for a in row["amounts"].split(";")] if row["amounts"] else []
        self.amounts = {w: a for w, a in zip(listed, amounts) if w in self.found} if len(amounts) == len(listed) else {}
        *town, self.state = [p.strip() for p in row["location"].split(",")]
        self.town = re.sub(r"[^a-z]|county", "", "".join(town).lower())
        self.time = datetime.strptime(row["date_tested"] or row["date"], "%b %d, %Y")
        said = row["sold_as"].lower()
        self.sold = {d for d, p in DRUGS.items() if re.search(p, said)} or (set() if re.search(r"unknown|not specified|^$", said) else {re.sub(r"[^a-z0-9]", "", said)})
        # "XX2024Z0000" is cut to "0000" or "Z000" in some places.
        cut = re.match(r"^(?:[A-Z]{2}20\d\d)?([A-Z]?)0*(\d+)([A-Z]{0,2})$", re.sub(r"\s", "", (code or row["code"]).upper()))
        self.code = cut.groups() if cut else None


def amounts_agree(x, y):
    if "inactive" in x + y:
        return True
    try:
        a, b = float(x), float(y)
        return abs(a - b) <= max(0.6, 0.03 * max(a, b))
    except ValueError:
        return ("trace" in x) == ("trace" in y)


def line_up(a, b, days):
    """0 if these are two samples. Otherwise a score: the higher, the more closely the two records line up."""
    shared, every = a.found & b.found, a.found | b.found
    same = len(shared) / len(every) if every else 1
    if same < 1 and not (same >= 0.8 and len(shared) >= 4):
        return 0
    code = bool(a.code and b.code and a.code[1:] == b.code[1:] and (a.code[0] == b.code[0] or not (a.code[0] and b.code[0])))
    both = [w for w in shared if w in a.amounts and w in b.amounts]
    wrong = sum(not amounts_agree(a.amounts[w], b.amounts[w]) for w in both)
    numbers = sum(a.amounts[w][:1].isdigit() and b.amounts[w][:1].isdigit() for w in both) - wrong
    if wrong > (1 if code and numbers >= 3 else 0):
        return 0
    gap = (b.time - a.time).days
    off = a.state != b.state or bool(a.town and b.town and a.town != b.town)
    off += not days[0] <= gap <= days[1]
    off += bool(a.sold and b.sold and not a.sold & b.sold)
    allowed = (numbers >= 3) + (0 if not code else 2 if same == 1 and len(shared) > 1 else 1)
    if off > allowed or abs(gap) > 420 and not code:
        return 0
    return 10 * same + 4 * code + min(numbers, 5) / 2 - 3 * off - 2 * wrong + (a.sold == b.sold) + bool(a.town and a.town == b.town) - min(abs(gap), 900) / 300


def twins(rows, others, days, codes=None):
    """Pairs of (row, the one of `others` that is the same sample). `days` is how much earlier and later the other may be dated."""
    A, B = [Record(r, (codes or {}).get(r["id"])) for r in rows], [Record(r) for r in others]
    by_result, by_place, by_code = (collections.defaultdict(list) for _ in range(3))
    for i, b in enumerate(B):
        by_result[b.found].append(i)
        by_place[b.state, b.town].append(i)
        if b.code:
            by_code[b.code[1]].append(i)
    scores = []
    for i, a in enumerate(A):
        near = {j for j in by_result[a.found] if abs((B[j].time - a.time).days) <= 420}
        if len(a.found) >= 4:
            near.update(j for j in by_place[a.state, a.town] if abs((B[j].time - a.time).days) <= 420)
        if a.code:
            near.update(by_code[a.code[1]])
        scores += [(s, i, j) for j in near if (s := line_up(a, B[j], days))]
    taken, given, pairs = set(), set(), []
    for _, i, j in sorted(scores, reverse=True):
        if i not in taken and j not in given:
            taken.add(i)
            given.add(j)
            pairs.append((rows[i], others[j]))
    return pairs
