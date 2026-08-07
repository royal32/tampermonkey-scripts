# Tampermonkey scripts

Personal userscripts for small quality-of-life improvements on Amazon, BeatSaver, eBay, IKEA, Tailscale, and other sites.

## Install

Install [Tampermonkey](https://www.tampermonkey.net/), then choose a script:

| Script | What it does |
| --- | --- |
| [Amazon Orders Keyword Filter](https://raw.githubusercontent.com/royal32/tampermonkey-scripts/main/Amazon%20Orders%20Keyword%20Filter%20(No%20Flash%2C%20Decrypt-Safe).user.js) | Hides orders matching locally configured keywords. |
| [Amazon Unit Price Gradient](https://raw.githubusercontent.com/royal32/tampermonkey-scripts/main/Amazon%20Unit%20Price%20Gradient%20%2B%20Sort%20%2B%20Title%20Verification.user.js) | Compares, color-codes, verifies, and sorts unit prices. |
| [BeatSaver Card Click](https://raw.githubusercontent.com/royal32/tampermonkey-scripts/main/BeatSaver%20Card%20Click%20%3D%20OneClick%20Install.user.js) | Makes non-interactive areas of map cards trigger OneClick install. |
| [BeatSaver Difficulty Filter](https://raw.githubusercontent.com/royal32/tampermonkey-scripts/main/BeatSaver%20Difficulty%20Filter.user.js) | Filters map listings by visible difficulty labels. |
| [eBay Best Offer Top Tab](https://raw.githubusercontent.com/royal32/tampermonkey-scripts/main/ebay-best-offer-top-tab.user.js) | Adds a persistent **Best Offer** choice beside All, Auction, and Buy It Now on eBay search results. ([docs](docs/ebay-best-offer-top-tab.md)) |
| [eBay Search Sanity Filter](https://raw.githubusercontent.com/royal32/tampermonkey-scripts/main/ebay-search-sanity-filter.user.js) | Removes junk eBay search results and listings that contradict selected processor, RAM, storage, year, or screen-size filters. ([docs](docs/ebay-search-sanity-filter.md)) |
| [IKEA 3D Model Downloader](https://raw.githubusercontent.com/royal32/tampermonkey-scripts/main/IKEA%203D%20Model%20Downloader.user.js) | Adds a 3D-model download button to IKEA product pages. |
| [Tailscale: Organize tagged devices](https://raw.githubusercontent.com/royal32/tampermonkey-scripts/main/Tailscale%3A%20Organize%20tagged%20devices.user.js) | Separates and compacts tagged devices in the admin console. |
| [18650 Store Sold out Product Filter](https://raw.githubusercontent.com/royal32/tampermonkey-scripts/main/18650%20Battery%20Store%20Sold%20Out%20Filter.user.js) | Adds sold-out product filter for 18650 Battery Store. |

Tampermonkey will check this repository for updates. When changing a script,
increment its `@version` before publishing.
