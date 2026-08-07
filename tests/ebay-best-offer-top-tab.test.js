'use strict';

const assert = require('assert');
const f = require('../ebay-best-offer-top-tab.user.js');

const base = 'https://www.ebay.com/sch/i.html?_nkw=macbook&_sacat=111422&_sop=1&RAM%2520Size=16%2520GB%7C32%2520GB';

assert.strictEqual(f.VERSION, '1.0.0');
assert.strictEqual(f.isBestOfferUrl(base), false);
assert.strictEqual(f.isBestOfferUrl(`${base}&LH_BO=1`), true);
assert.strictEqual(f.selectedFormatParam(`${base}&LH_Auction=1`), 'LH_Auction');
assert.strictEqual(f.selectedFormatParam(`${base}&LH_BIN=1`), 'LH_BIN');
assert.strictEqual(f.selectedFormatParam(`${base}&LH_All=1`), 'LH_All');
assert.strictEqual(f.selectedFormatParam(base), null);
assert.strictEqual(f.selectedFormatParam(`${base}&LH_BIN=1&LH_BO=1`), 'LH_BO');

const best = new URL(f.makeBestOfferUrl(base));
assert.strictEqual(best.searchParams.get('LH_BO'), '1');
assert.strictEqual(best.searchParams.get('_nkw'), 'macbook');
assert.strictEqual(best.searchParams.get('_sacat'), '111422');
assert.strictEqual(best.searchParams.get('_sop'), '1');
assert.strictEqual(best.searchParams.get('RAM%20Size'), '16%20GB|32%20GB');

for (const input of [
    `${base}&LH_All=1`,
    `${base}&LH_Auction=1`,
    `${base}&LH_BIN=1`,
    `${base}&LH_BO=1`,
    `${base}&LH_All=1&LH_Auction=1&LH_BIN=1&LH_BO=1`
]) {
    const url = new URL(f.makeBestOfferUrl(input));
    assert.strictEqual(url.searchParams.get('LH_BO'), '1');
    assert.strictEqual(url.searchParams.has('LH_All'), false);
    assert.strictEqual(url.searchParams.has('LH_Auction'), false);
    assert.strictEqual(url.searchParams.has('LH_BIN'), false);
}

assert.strictEqual(f.makeBestOfferUrl('not a url'), 'not a url');
assert.strictEqual(f.isBestOfferUrl('not a url'), false);

console.log('All tests passed.');
