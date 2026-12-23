# Ideas to come back to

These seven pieces came off the page in December 2026. The first five made it too cluttered together. The last two came off because the logos weren't important enough and a look-up needs every sample, which this site keeps to itself. The ideas are still good, so they are kept here. The page doesn't link to or load anything in this folder.

The numbers for the first five are from 23,924 samples from all over the world, before StreetCheck's were added. The numbers for the pill logos are from all 43,347. The page now counts 33,218 samples, all from the US, so put back, every one of these pieces would show different numbers.

## Samples per year

![Samples per year](samples-per-year/picture.png)

**What it shows.** One bar for each year, split by result. You could drag across the bars to pick a range of years.

**What's worth keeping.** Testing grew a lot. Through 2014 there were fewer than 400 samples a year, and almost none say what they were sold as. The most came in 2023: 3,816. DrugsData.org's results stop in August 2024.

**Why it came off.** It says more about testing than about the drugs. Grouping the dots by year already shows the same bars, and the year menus still pick a range.

## What else was in the samples?

![What else was in the samples?](what-else/picture.png)

**What it shows.** Bands run from what samples were sold as to what else was in them. A wider band means more samples. One view is for samples without the drug they were sold as. The other is for samples that had it, with something mixed in.

**What's worth keeping.** A missing drug was often swapped for a relative of it. Of 898 samples sold as MDMA with no MDMA in them, 263 had MDA. Of 613 benzos that weren't the one they were sold as, 166 had bromazolam. And xylazine, an animal sedative, was mixed into 863 opioid samples, more than anything else.

**Why it came off.** It's a lot to take in at once. The findings already tell the biggest of these stories.

## Which substances turn up together?

![Which substances turn up together?](found-together/picture.png)

**What it shows.** A bubble for each substance. Bigger bubbles were in more samples, and lines connect substances found in the same sample. The colors show whether it was the drug itself, mixed in, or there instead.

**What's worth keeping.** Some substances almost always come together. Of 1,565 samples with xylazine, 1,544 also had fentanyl. Caffeine was in 2,302 samples, and only 5 of those were sold as caffeine.

**Why it came off.** It takes a while to read. Many of the names are leftovers from making a drug, which most people won't know.

## Where the samples came from

![Where the samples came from](map/picture.png)

**What it shows.** A globe with a circle for each state and country. Bigger circles mean more samples, and the colors show the results. It could spin, or fly to the US, Europe or the whole world.

**What's worth keeping.** Results depend on the place, partly because people send in different drugs. In Massachusetts, 61% of samples contained fentanyl. In Switzerland, where most were sold as MDMA, it was 1 of 3,503.

**Why it came off.** It mostly shows where testing happens. The region and state menus still let you look at one place.

## Results by state and country

![Results by state and country](places/picture.png)

**What it shows.** The same numbers as the map, as a table with a row for each place.

**What's worth keeping.** It's the quickest way to compare two places. Of samples sold as a specific drug, 76% were exactly as sold in Austria and 32% in Massachusetts.

**Why it came off.** It's long, and 57 of its 99 rows have fewer than 20 samples, so their percentages don't mean much.

## Pill logos

![Pill logos](pill-logos/picture.png)

**What it shows.** A row for each of the ten most common pill logos and a dot for each pill, placed by how much MDMA was in it. It was a tab under "What the labs found", next to the drugs.

**What's worth keeping.** The same logo can mean very different doses. One Punisher pill had 6 mg of MDMA and another had 321 mg. Of 1,349 pills with these logos, 1,220 had more than 120 mg, which SaferParty in Zurich calls a high dose. It mostly posts warnings about strong pills, though, so weaker ones are missing.

**Why it came off.** It isn't about a drug, like the other tabs are, and it wasn't important enough for now. The pills were weighed by services in Switzerland and Austria, and the page doesn't count their results.

## Look up a sample

**What it shows.** A search box over a table with a row for every sample: its name, what it was sold as, what the lab found, when, where, and a link to the full result. Clicking a heading sorts it.

**What's worth keeping.** People can check a pill or a bag they've heard about, by name, substance or town. The table follows the menus, so it can list every opioid sample from Oregon in 2025, for example. DrugsData.org and StreetCheck have their own search pages for the same thing.

**Why it isn't on the page.** It needs a row for every sample, and this site only gives out counts. There's no picture here, because one would show rows of samples.

## How to put one back

Every folder has these files:

| File | What it is |
|---|---|
| `section.html` | The markup |
| `words.json` | The words |
| `style.css` | The look |
| `map.js`, `places.js` and so on | The drawing and the calculations behind it |
| `picture.png` | How it looked on the page. The look-up has none |

These pieces work from single samples. The page only gets counts, so each one needs its numbers from somewhere else first:

| Piece | Where its numbers can come from |
|---|---|
| Samples per year, results by state and country, the map | The counts the page already has. In the calculation, use `groups` in place of `classified`, and add up the groups' own numbers (`tally` in `src/counts.js` does that) instead of counting samples. They only have US states in them. For the rest of the world, set `ONLY_US` to `false` in `src/calcs.js` first |
| What else was in the samples, which substances turn up together, pill logos | New totals. Move the calculation to `src/calcs.js`, add its result to `src/make-counts.js`, and read it in `src/counts.js`. Keep small numbers out: "1 sample sold as ketamine in Ohio had caffeine in it" says what was in a single sample. The pill logos also need the results DrugsData.org reposted from other services, which `isCounted` in `src/calcs.js` leaves out |
| Look up a sample | Nowhere. It needs every sample, and only counts leave the computer that builds the site |

Then, for the rest:

1. Paste `section.html` into `src/explore.html`, where you want it. "Samples per year" goes at the end of the "One dot for every sample" part. The pill logos go into `src/top.html` instead, and the comments in the file say where.
2. Add the block in `words.json` to `src/copy.json`. Three of them also use words from the look-up's block, such as the heading "Result".
3. Paste `style.css` at the end of `src/site.css`.
4. Copy the `.js` file into `src/`, and add its name at the end of `SCRIPTS` in `build_site.py`.
5. Two of them need a library. Copy it into `assets/vendor/`, and add its name to `VENDOR` in `build_site.py`.
   - "What else was in the samples?" needs `d3-sankey.min.js`.
   - The map needs `topojson-client.min.js`. Copy `map.json` into `assets/vendor/` too.
6. Run `py build_site.py`.

The pictures show the old layout, with the title on the left. Put back, a section takes the same shape as the others on the page now, with the title on top.

## Files from others

| File | From | License |
|---|---|---|
| `what-else/d3-sankey.min.js` | d3-sankey 0.12.3 | BSD-3-Clause |
| `map/topojson-client.min.js` | topojson-client 3.1.0 | ISC |
| `map/map.json` | world-atlas 2.0.2 (110m countries) and us-atlas 3.0.1 (states, simplified), merged | ISC; Natural Earth and US Census data, public domain |
