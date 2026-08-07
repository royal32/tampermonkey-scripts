# eBay Best Offer Top Tab

Adds a fourth **Best Offer** choice to eBay's format tabs at the top of search results, beside **All**, **Auction**, and **Buy It Now**.

## Why

eBay exposes **Accepts Offers** in the left sidebar, using the `LH_BO=1` search parameter, but normally omits it from the format tabs at the top. Oddly, when the filter is already active, eBay may render a native fourth **Accepts Offers** tab.

This userscript makes that choice consistently available at the top and labels it **Best Offer**.

## Behavior

- Uses eBay's existing `.srp-format-tabs` / `fake-tabs` markup and classes so the added item matches the native control.
- Preserves the current query, category, sort order, price limits, item-specific filters, and other search parameters.
- Clears conflicting `LH_All`, `LH_Auction`, and `LH_BIN` flags before setting `LH_BO=1`.
- If eBay already rendered its native **Accepts Offers** tab, reuses that tab rather than creating a duplicate.
- Keeps the active-tab highlight correct when navigating between All, Auction, Buy It Now, and Best Offer.
- Watches eBay's dynamic page updates and restores the tab if the format control is replaced.

## Validation

The script was checked against both supplied eBay webarchives:

- One capture had the native fourth **Accepts Offers** tab because `LH_BO=1` was active.
- The other had only **All / Auction / Buy It Now**.

Unit tests cover URL construction, preservation of unrelated search parameters, conflict removal, and active Best Offer detection.
