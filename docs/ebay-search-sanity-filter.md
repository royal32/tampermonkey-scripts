# eBay Search Sanity Filter

Tampermonkey userscript for cleaning up eBay laptop search results when eBay returns listings that contradict selected filters or are obviously not the product being searched for.

## Install

1. Install Tampermonkey in your browser.
2. Import `ebay-search-sanity-filter.user.js` into Tampermonkey (Dashboard → Utilities → Import from file), or create a new userscript and paste the file contents.
3. Visit an eBay search-results page under `/sch/`.
4. A **Sanity: N hidden** button appears at the lower-right. Click it to open settings and see exactly why listings were filtered.

## Default behavior

The script keeps eBay's own filters, then applies a second local pass. By default it:

- Enforces selected **Processor** values when a listing states a processor.
- Enforces selected **RAM** values, including common shorthand such as `8G`, `M1 8 256 SSD`, and `16/512 SSD`.
- Enforces selected **SSD/storage capacity**, **release year**, and **screen size** when those facets are selected and the listing supplies the corresponding data.
- Hides explicit Intel/AMD listings when they conflict with the selected CPU filter.
- When only Apple M-series processors are selected, rejects MacBooks that are unambiguously from 2019 or earlier even if the seller omitted the word Intel.
- Hides **box only**, **empty box**, packaging-only, and common MacBook component/accessory listings.
- Hides obvious wrong Apple products such as iPads when the search is for MacBooks.
- Hides **parts only**, **for parts**, **as-is**, defective, no-power, damaged-screen, locked, and similar repair listings.
- Watches eBay's dynamically inserted/infinite-scroll results and rescans automatically.
- Reads selected facets from both the URL and checked eBay sidebar controls.

## Controls

The floating panel lets you independently disable processor/RAM/storage/year/screen enforcement, junk filtering, parts/repair filtering, or wrong-product filtering.

**Strict mode** is off by default. If enabled, a listing is also hidden when it fails to state the selected processor or RAM at all. Leaving strict mode off avoids discarding potentially valid listings whose sellers omitted a specification from the title.

**Show filtered results** displays rejected cards dimmed with the rejection reason. From there, **Keep this listing** permanently allow-lists that listing ID until you clear kept listings.

You can also enter custom blocked phrases, one per line or comma-separated.

## Validation against the supplied captures

The rule engine was tested against both supplied eBay webarchives, using their real result-card titles/subtitles and active filter URLs.

- Capture 1: 38 / 38 result cards rejected. The remaining apparent matches after the first pass were themselves old Intel-era MacBooks, packaging-only listings, or trackpad-only listings.
- Capture 2: 32 / 60 result cards rejected; the retained cards were matching M-series / selected-memory listings under the default rules.
- The included unit tests cover filter parsing, 8 GB mismatches, Intel mismatches, Apple-silicon date inference, empty boxes, retail-box listings, MacBook components, wrong products, strict mode, allow-listing, parts-condition override, storage/year/screen mismatches, and common seller shorthand.

## Notes

The script does not delete eBay's DOM nodes; it adds/removes CSS classes. This is less disruptive to eBay's dynamic page code and makes filtered results reversible.

The parts/repair rule is intentionally enabled by default because those listings dominate the supplied captures. Turn it off in the panel if you intentionally shop for repairable machines. If eBay's explicit "For parts or not working" condition is selected, the script automatically stops applying its own parts/repair rejection rule.
