'use strict';
const assert = require('assert');
const fs = require('fs');
const f = require('../ebay-search-sanity-filter.user.js');

const sampleUrl = 'https://www.ebay.com/sch/i.html?Processor=Apple%2520M1%7CApple%2520M1%2520Max%7CApple%2520M1%2520Pro%7CApple%2520M2%7CApple%2520M2%2520Pro%7CApple%2520M3&RAM%2520Size=16%2520GB%7C24%2520GB%7C32%2520GB%7C64%2520GB&_nkw=macbook&_sacat=111422';
const facets = f.parseActiveFacetsFromUrl(sampleUrl);
assert.deepStrictEqual([...facets.ram].sort((a,b)=>a-b), [16,24,32,64]);
assert(facets.processor.has('m1') && facets.processor.has('m2 pro') && facets.processor.has('m3'));

const classify = (title, subtitle = '', customFacets = facets, settings = {}) =>
  f.classifyListing({title, subtitle, id:'x', href:'https://www.ebay.com/itm/123456789012'}, customFacets, {...f.DEFAULTS, ...settings}, new Set());

assert(classify('Apple MacBook Pro M1 8GB RAM 256GB SSD').some(x => x.startsWith('RAM mismatch')));
assert(classify('MacBook Pro 2020 Intel Core i7 16GB RAM 512GB SSD').some(x => x.startsWith('processor mismatch')));
assert(classify('MacBook Pro 2019 15 inch Touch Bar').includes('pre-Apple-silicon MacBook'));
assert(classify('Apple iPad 7th Gen').includes('different Apple product'));
assert(classify('Apple MacBook Air M3 Box Only 24GB RAM 512GB SSD').includes('empty box / packaging only'));
assert(classify('Genuine Apple MacBook Pro Original Retail Box w/ Manuals').includes('empty box / packaging only'));
assert(classify('Apple MacBook Pro 16 M1 Pro - Track pad - Silver').includes('MacBook accessory / component'));
assert(classify('Apple MacBook Air M2 16GB RAM 512GB SSD').length === 0);
assert(classify('Apple MacBook Pro M1 16GB RAM 512GB SSD with original box').length === 0);
assert(classify('Apple MacBook Air A2337 M1 512GB SSD', '', facets, {strictSelectedSpecs:true}).includes('selected RAM not stated'));

const allow = new Set(['42']);
assert.deepStrictEqual(f.classifyListing({title:'Empty Box MacBook Pro M1', subtitle:'', id:'42', href:''}, facets, {...f.DEFAULTS}, allow), []);

const partsFacets = f.parseActiveFacetsFromUrl(sampleUrl + '&LH_ItemCondition=7000');
assert(!classify('MacBook Pro M1 16GB RAM 512GB SSD for parts', '', partsFacets).includes('parts / damaged / repair listing'));

const richer = f.parseActiveFacetsFromUrl('https://www.ebay.com/sch/i.html?SSD%2520Capacity=512%2520GB&Release%2520Year=2023&Screen%2520Size=14-14.9%2520in&_nkw=macbook');
assert(classify('MacBook Pro 2022 13.3 inch 16GB RAM 256GB SSD', 'Pre-Owned · 2022 · 13.3 in · 256 GB', richer).some(x => x.startsWith('storage mismatch')));
assert(classify('MacBook Pro 2022 13.3 inch 16GB RAM 512GB SSD', 'Pre-Owned · 2022 · 13.3 in · 512 GB', richer).some(x => x.startsWith('year mismatch')));
assert(classify('MacBook Pro 2023 13.3 inch 16GB RAM 512GB SSD', 'Pre-Owned · 2023 · 13.3 in · 512 GB', richer).some(x => x.startsWith('screen-size mismatch')));

assert.deepStrictEqual([...f.extractRamCandidates('M1 8 256 SSD')], [8]);
assert.deepStrictEqual([...f.extractRamCandidates('M2 16/512 SSD')], [16]);
assert.deepStrictEqual([...f.extractRamCandidates('M3 24GB unified memory 1TB SSD')], [24]);
assert.deepStrictEqual([...f.extractStorageCandidates('M1 8 256 SSD','')], [256]);
assert.deepStrictEqual([...f.extractScreenSizes('MacBook Pro 16.2"')], [16.2]);

console.log('All tests passed.');
