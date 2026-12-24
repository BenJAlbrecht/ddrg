# Where the data comes from

The page shows counts made from the data below. The data itself isn't part of this project. Only samples that people in the US sent in or gave to a testing program are counted: 33,218 of the 43,347 below. The README says why.

**DrugsData.org.** 20,195 results published from 1996 through August 2024, copied on December 21, 2026. DrugsData.org is run by the Erowid Center. Results from partner services keep the service's name in `data_source`.

- The page counts 10,253 of them, from July 2001 through April 2024. It leaves out 6,797 results from partner services, 2,459 samples bought online and 686 from other countries, Puerto Rico or an unknown place.

**UNC Street Drug Analysis Lab · OpioidData.org.** Samples from seven states, added by `import_unc.py`.

- Official files, refreshed daily: `analysis_dataset.csv` and `lab_detail.csv` for each state, at https://data.streetsafe.supply/datasets/NC/ and the same for MI, NM, NV, OR, TN and WA
- The six states other than North Carolina are used with the lab's permission.
- License for North Carolina: "Data and code released under CC0 1.0 (public domain dedication). Attribution is not required, but is requested: UNC Street Drug Analysis Lab · OpioidData.org." (https://github.com/opioiddatalab/ncslides)
- The lab also asks that its data be used only to prevent health harms, never for drug scheduling or prosecution, that it be credited, and that code built on it be public.
- The rows here are the official files as downloaded on December 23, 2026: 15,273 samples finished from January 2022 through December 2026 (Washington 7,740, North Carolina 3,396, Michigan 1,490, New Mexico 1,341, Oregon 1,094, Tennessee 145, Nevada 65, and one each from Arizona and Texas). All of them are counted. Another 26 are left out because DrugsData or What The Cut already lists the same sample. Running `py import_unc.py` replaces them with the current files.
- Changed from the original: column names, substance names matched to DrugsData's, dates written out, and `UNC-` added to sample numbers.

**What The Cut.** Drug checking results from Reno, Nevada, added by `import_reno.py`.

- A free, confidential and anonymous drug checking program at 719 W 5th Street, Reno: https://whatthecut.org
- 333 samples from its eight public reports for November 2025 through September 2026, typed out from the pictures into `what_the_cut_reports.csv`. All of them are counted.
- Changed from the original: totals turned into one row per sample, substance names matched to DrugsData's, and each report dated the last day of its last month. The reports carry a "discard after" date because they are local alerts; here they are kept as a record of what was found.

**StreetCheck.** Drug checking results from community programs in nine states, added by `import_streetcheck.py`.

- Run by Brandeis University's Opioid Policy Research Collaborative with the Massachusetts Department of Public Health: https://streetcheck.org
- 7,546 of the 18,764 samples in its public results table (https://streetcheck.org/Public/Results), copied on December 23, 2026. The page counts 7,359 of those and leaves out 178 bought online and 9 from other countries.
- Changed from the original: samples already in this file through DrugsData or UNC left out, along with samples that have no lab result and police seizures; substance names matched to DrugsData's; each sample dated the last day of the month it was entered, because the table gives only the month.

**DEA.** Lab results for drugs its agents seized, counted by `import_dea.py`. Only "How strong was it?" uses them.

- DEA Laboratory Information Management System (LIMS) Data, released in December 2023: 360,032 exhibits from 2010 through 2022 in the 50 states and DC. A work of the US government.
- Citation the DEA suggests: DEA. 1 December, 2023. DEA Laboratory Information Management System (LIMS) Data. Retrieved from https://www.dea.gov/dea-laboratory-information-management-system-lims-data
- Changed from the original: counted by drug, year and purity into `dea_purity.csv`. Purity was measured for 82,476 exhibits. The DEA says its prices don't show street prices, so they aren't used.
