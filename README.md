# Drug-checking results · 1996–2024

An interactive website about lab results for street drugs: how often a sample contained only what it was sold as, that drug plus other substances, or something else entirely, and how that changed by drug, year and place. It uses all 20,195 results published on DrugsData.org between 1996 and 2024, plus samples from three places that still publish new ones: the UNC Street Drug Analysis Lab, which tests for programs in seven states, StreetCheck, which testing programs in nine states use, and What The Cut in Reno, Nevada. Every chart in the explorer filters the page, and filtered views can be shared by URL.

Live page: https://benjalbrecht.github.io/ddrg/

## Data

The full data has a row for each sample. It isn't part of this project. The page only gets counts, in `data/counts.json`: how many samples there were of each kind of drug from each state or country, year and source, how many had each result, and how many contained fentanyl. That is also the most anyone can learn from it about one sample. What else a sample contained, its name, number, photo, town and date are not in there.

Substances are only counted by what the samples were sold as and how they turned out. Counted by place as well, some numbers would be so small that they'd show what was in a single sample. That's why the "Contains" menu works on its own.

The counts are made from `data/drugsdata_all.csv`, which stays on the computer that builds the site. Its main columns:

| Column | What it says |
|---|---|
| `source` | The public dataset the row came from: `DrugsData.org`, `StreetCheck`, `UNC Street Drug Analysis Lab` or `What The Cut` |
| `data_source` | Who did the test, as that dataset reports it: DrugsData, SaferParty.ch, CheckIt!, DanceSafe, StreetCheck, UNC, What The Cut and others |
| `id` | The sample's number at its source. UNC's start with `UNC-` and StreetCheck's with `SC-` so they can't clash. What The Cut doesn't number its samples, so theirs are made up here: `WTC-`, year and month, then a count |

- [DrugsData.org](https://www.drugsdata.org/) is the drug-checking archive run by Erowid, with results from its own lab and partner services.
- The [UNC Street Drug Analysis Lab](https://www.opioiddata.org/) tests samples mailed in by harm reduction and public health programs. It shares two files for each of seven states (North Carolina, Michigan, Nevada, New Mexico, Oregon, Tennessee and Washington), refreshed daily. North Carolina's are released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), and the others are used here with the lab's permission. It asks for credit, that its data only be used to prevent harm, and that code built on it be public. See `data/CREDITS.md`.

- [StreetCheck](https://streetcheck.org/Public/Results) is Brandeis University's app for community drug checking programs, mostly in the Northeast. `import_streetcheck.py` downloads its public table and adds the samples that are new.
- [What The Cut](https://whatthecut.org/) is a free, anonymous drug checking program in Reno, Nevada. It posts a report every month or two as a picture, with counts instead of single results. The reports are typed out in `data/what_the_cut_reports.csv`, which isn't part of this project either, and `import_reno.py` turns each line into that many samples.

This is an independent analysis and is not affiliated with DrugsData, Erowid, UNC, StreetCheck or What The Cut. People choose which samples to send in, so the results describe what was tested, not the whole drug supply.

## Method

Each sample's "sold as" text is matched to a category using drug and street names (molly and XTC count as MDMA, for example). The claimed drug is then checked against what the lab found. "Exactly as sold" means the claimed drug was found with nothing else, apart from its natural companions (such as coca or opium alkaloids), leftovers from making fentanyl, ketamine or meth, pill fillers, and the acetaminophen in pills like Percocet. "Mixed" means the drug was found along with anything else, cuts included. "Not as sold" means the claimed drug was not found. Samples with no claim, and about 660 sold as rarer drugs with no matching rule, are left out of these shares. "Contained fentanyl" counts fentanyl and its analogs, not precursors alone. Place is the US state or the country at the end of the location, and years are the year DrugsData published the result.

The opening and the percentages under "What the labs found" count samples people sent in: the ones sent straight to DrugsData, and all of UNC's, StreetCheck's and What The Cut's. The results DrugsData republishes from other services are left out there, because SaferParty in Zurich and CheckIt! in Vienna mostly post warnings (extra-strong pills, unexpected drugs), and their share of the data grew every year. Counting them made the rise in samples that were just MDMA look steeper than it was. The explorer counts every sample, except the chart of results over time, which follows the same rule until a source, region or place is picked. The pink cocaine finding uses every source, since it reports counts, not trends. DrugsData's results stop in August 2024, so later years come from the other three sources. A new source counts everywhere unless it only posts warnings (see `counted` in `src/calcs.js`).

For UNC's samples, "sold as" is what the sender expected the sample to be, the date is when the lab finished testing it, and the lab's names for substances are matched to DrugsData's (the list is in `import_unc.py`). UNC reports traces much more often than DrugsData does and also tests residue from used bags and cottons, so its samples come out "mixed" more often.

A sample listed by two sources counts once. `same_sample.py` decides which records are the same sample by the whole record, not the id, because every lab numbers and names samples its own way: the same substances in the same amounts, and a place, date and "sold as" that line up. A matching id only counts as extra support. That removed 5,538 of StreetCheck's samples and 26 of UNC's; 99.5% of StreetCheck's list exactly the same substances as their twin. StreetCheck samples with no lab result, police seizures and samples entered twice are left out too. "Sold as" is what the sample was suspected to be. The table gives only the month, so each sample is dated the last day of it and the page shows the month.

What The Cut's reports give totals, such as "5 of 24 had methamphetamine and DMA". Where one says how many samples had something extra but not which ones, the extras are spread evenly; those lines carry a note in the typed-out reports. Two reports name something only as "other drugs", which is entered as `Unidentified`. Its dates are the last day of each report's month, and the page shows only the month. The November 2025 to September 2026 reports are in; earlier ones, from May 2024 on, are not.

## Rebuild

```
py build_site.py
```

This counts the samples and rebuilds `data/counts.json`, `index.html`, `assets/site.css` and `assets/site.js`. Counting needs [Node.js](https://nodejs.org). Without the full data, the counts stay as they are and the rest is rebuilt, so the words and the look can be changed on any computer.

To publish a new DrugsData.org export, add `--data new.csv`; rows from other sources stay. To bring in UNC's latest samples, run `py import_unc.py` first, then `py import_streetcheck.py`, which leaves out samples UNC also has. StreetCheck's download asks for one page at a time, so it takes about 15 minutes. To add a Reno report, type its lines at the end of `data/what_the_cut_reports.csv` and run `py import_reno.py` first. Edit the files in `src/`, not the built ones:

| File | What it holds |
|---|---|
| `copy.json` | Every word on the page, in one place |
| `nav.html`, `top.html`, `explore.html`, `bottom.html` | The page, in order |
| `calcs.js` | How samples are classified and counted. Runs when the site is built |
| `make-counts.js` | Runs `calcs.js` on the full data and keeps only the counts |
| `counts.js` | What the menus ask for, worked out from the counts. Runs in the page |
| `opening.js` | The sound wave of 100 samples and the mirror ball |
| `light.js` | The mirror ball's light on the whole page |
| `story.js` | The findings |
| `explore.js` | The filters and the charts they work on (D3) |
| `shared.js`, `runtime.js` | Chart helpers; loading, filters and redrawing |
| `site.css` | The look |

D3 and the font are in `assets/vendor/`, so the page loads nothing from other sites.

`ideas/` keeps what came off the page in December 2026: samples per year, what else was in the samples, which substances turn up together, the map, results by place, pill logos, and looking up a sample. Its notes say what each one was good for and how to put it back.

Serve the folder over http to preview it (`py -m http.server`), since the counts are fetched and that fails from `file://`.
