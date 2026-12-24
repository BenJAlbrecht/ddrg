# Drug-checking results in the US · 2001–2026

An interactive website about lab results for street drugs: how often a sample contained only what it was sold as, that drug plus other substances, or something else entirely, and how that changed by drug, year and state. It counts 33,218 samples that people in the US sent in or gave to a testing program. They come from DrugsData.org, which took samples until April 2024, and from three places that still publish new ones: the UNC Street Drug Analysis Lab, which tests for programs in seven states, StreetCheck, which testing programs in nine states use, and What The Cut in Reno, Nevada. Every chart in the explorer filters the page, and filtered views can be shared by URL.

Live page: https://benjalbrecht.github.io/ddrg/

## Data

The full data has a row for each sample. It isn't part of this project. The page only gets counts, in `data/counts.json`: how many samples there were of each kind of drug from each state, year and source, how many had each result, and how many contained fentanyl. That is also the most anyone can learn from it about one sample. What else a sample contained, its name, number, photo, town and date are not in there.

In the explorer, substances are only counted by what the samples were sold as and how they turned out. Counted by state, source or year as well, some numbers would be so small that they'd show what was in a single sample. That's why the "Contains" menu works on its own, with no lines over time. Even so, some groups are small: only 61 samples in the ketamine group weren't what they were sold as. Where fewer than 100 samples share a drug and a result, a substance that was in more than half of them is left off the menu.

The counts are made from `data/drugsdata_all.csv`, which stays on the computer that builds the site. It has 43,347 samples, and the page counts 33,218 of them. Its main columns:

| Column | What it says |
|---|---|
| `source` | The public dataset the row came from: `DrugsData.org`, `StreetCheck`, `UNC Street Drug Analysis Lab` or `What The Cut` |
| `data_source` | Who did the test, as that dataset reports it: DrugsData, SaferParty.ch, CheckIt!, DanceSafe, StreetCheck, UNC, What The Cut and others |
| `id` | The sample's number at its source. UNC's start with `UNC-` and StreetCheck's with `SC-` so they can't clash. What The Cut doesn't number its samples, so theirs are made up here: `WTC-`, year and month, then a count |

- [DrugsData.org](https://www.drugsdata.org/) is the drug-checking archive run by Erowid, with results from its own lab and partner services. The page only counts the samples people sent to DrugsData itself.
- The [UNC Street Drug Analysis Lab](https://www.opioiddata.org/) tests samples mailed in by harm reduction and public health programs. It shares two files for each of seven states (North Carolina, Michigan, Nevada, New Mexico, Oregon, Tennessee and Washington), refreshed daily. North Carolina's are released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), and the others are used here with the lab's permission. It asks for credit, that its data only be used to prevent harm, and that code built on it be public. See `data/CREDITS.md`.
- [StreetCheck](https://streetcheck.org/Public/Results) is Brandeis University's app for community drug checking programs, mostly in the Northeast. `import_streetcheck.py` downloads its public table and adds the samples that are new.
- [What The Cut](https://whatthecut.org/) is a free, anonymous drug checking program in Reno, Nevada. It posts a report every month or two as a picture, with counts instead of single results. The reports are typed out in `data/what_the_cut_reports.csv`, which isn't part of this project either, and `import_reno.py` turns each line into that many samples.

"How strong was it?" uses a fifth source, kept apart from the samples. The [DEA](https://www.dea.gov/dea-laboratory-information-management-system-lims-data) publishes a row for each exhibit its labs analyzed from 2010 through 2022, with purity in steps of 10 points. These are seizures, not samples people sent in, so they are never added to the counts above. `import_dea.py` counts them by drug, year and purity into `data/dea_purity.csv`, which is all the page uses and is part of this project.

This is an independent analysis and is not affiliated with DrugsData, Erowid, UNC, StreetCheck, What The Cut or the DEA. People choose which samples to send in, so the results describe what was tested, not the whole drug supply.

## Which samples count

The opening, the findings and the explorer all count the same samples. The rules are at the top of `src/calcs.js`, the only place that decides it:

- **Samples people sent in themselves or gave to a testing program.** DrugsData.org also reposted 6,797 results from other services, such as SaferParty in Zurich, CheckIt! in Vienna and DanceSafe in the US. Those mostly post warnings about extra-strong pills and unexpected drugs, so counting them would bend every percentage and trend.
- **Samples from the 50 states and DC.** Another 2,637 samples were bought online, and most of those don't say where they came from. The last 695 are from other countries, Puerto Rico or an unknown place, too few to say anything about a country.
- **For lines over time, years with at least 100 samples of a drug** (`MIN_YEAR`). With fewer, chance alone can move a percentage by 10 points or more.

To count other places again, set `ONLY_US` to `false` and build. The menus, the dots and the numbers then include every country and the samples bought online. The words don't change by themselves, so look for "US" and "state" in `src/copy.json`.

## Method

Each sample's "sold as" text is matched to a category using drug and street names (molly and XTC count as MDMA, for example). The claimed drug is then checked against what the lab found. "Exactly as sold" means the claimed drug was found with nothing else, apart from its natural companions (such as coca or opium alkaloids), leftovers from making fentanyl, ketamine or meth, pill fillers, and the acetaminophen in pills like Percocet. "Mixed" means the drug was found along with anything else, cuts included. "Not as sold" means the claimed drug was not found. Samples with no claim, and 415 sold as rarer drugs with no matching rule, are left out of these shares. "Contained fentanyl" counts fentanyl and its analogs, not precursors alone. The state is the one at the end of the sample's location, and years are the year DrugsData published the result.

The samples people sent to DrugsData stop in April 2024, so later years come from the other three sources. Where the samples came from also changed: about three in four since 2025 are from Washington, Massachusetts and North Carolina.

For UNC's samples, "sold as" is what the sender expected the sample to be, the date is when the lab finished testing it, and the lab's names for substances are matched to DrugsData's (the list is in `import_unc.py`). UNC reports traces much more often than DrugsData does and also tests residue from used bags and cottons, so its samples come out "mixed" more often.

A sample listed by two sources counts once. `same_sample.py` decides which records are the same sample by the whole record, not the id, because every lab numbers and names samples its own way: the same substances in the same amounts, and a place, date and "sold as" that line up. A matching id only counts as extra support. That removed 5,538 of StreetCheck's samples and 26 of UNC's; 99.5% of StreetCheck's list exactly the same substances as their twin. StreetCheck samples with no lab result, police seizures and samples entered twice are left out too. "Sold as" is what the sample was suspected to be. The table gives only the month a sample was entered, so each one is dated the last day of that month.

What The Cut's reports give totals, such as "5 of 24 had methamphetamine and DMA". Where one says how many samples had something extra but not which ones, the extras are spread evenly; those lines carry a note in the typed-out reports. Two reports name something only as "other drugs", which is entered as `Unidentified`. Each sample is dated the last day of its report's last month. The November 2025 to September 2026 reports are in; earlier ones, from May 2024 on, are not.

## Rebuild

```
py build_site.py
```

This counts the samples and rebuilds `data/counts.json`, `index.html`, `assets/site.css` and `assets/site.js`. Counting needs [Node.js](https://nodejs.org). Without the full data, the counts stay as they are and the rest is rebuilt, so the words and the look can be changed on any computer.

Edit the files in `src/`, not the built ones:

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
| `strength.js` | "How strong was it?", from the DEA's exhibits |
| `explore.js` | The filters and the charts they work on (D3) |
| `shared.js`, `runtime.js` | Chart helpers; loading, filters and redrawing |
| `site.css` | The look |

D3 and the font are in `assets/vendor/`, so the page loads nothing from other sites.

### Add new data

This needs the full data in `data/`. Skip the steps you don't have anything new for, but keep the order, since each import leaves out the samples the ones before it already have.

1. **DrugsData.org:** run `py build_site.py --data new.csv` with the new export. Rows from other sources stay.
2. **What The Cut:** type the new report's lines at the end of `data/what_the_cut_reports.csv` and run `py import_reno.py`.
3. **UNC:** run `py import_unc.py`, which downloads the lab's current files.
4. **StreetCheck:** run `py import_streetcheck.py`. It asks for one page at a time, so it takes about 15 minutes.
5. **DEA:** if it releases a newer file, run `py import_dea.py --file` with it. This one doesn't need the full data.
6. Change `COPIED` at the top of `src/calcs.js` to the day you copied the data. The page marks that year as unfinished. Change the dates in `src/copy.json` and the numbers in `data/CREDITS.md` too.
7. Run `py build_site.py`, then read the notes in `src/copy.json` again. The build fills in the numbers in {braces}, but not words like "about two thirds" or "mostly from Washington".

Add at least half a year of results at a time. Anyone can compare the counts before and after an update, and after a small one the difference can show everything that was in a single new sample.

`ideas/` keeps what came off the page in December 2026: samples per year, what else was in the samples, which substances turn up together, the map, results by place, pill logos, and looking up a sample. Its notes say what each one was good for and how to put it back.

Serve the folder over http to preview it (`py -m http.server`), since the counts are fetched and that fails from `file://`.
