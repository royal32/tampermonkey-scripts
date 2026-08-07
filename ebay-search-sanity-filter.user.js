// ==UserScript==
// @name         eBay Search Sanity Filter
// @namespace    https://openai.com/
// @version      1.0.0
// @description  Removes obvious junk and listings that explicitly contradict selected eBay laptop filters (RAM, processor, SSD, year, screen size).
// @author       OpenAI
// @match        https://www.ebay.com/sch/*
// @match        https://ebay.com/sch/*
// @include      /^https?:\/\/(?:www\.)?ebay\.[^/]+\/sch\/.*$/
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// ==/UserScript==

(function (factory) {
    'use strict';
    const api = factory();
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
        return;
    }
    api.boot();
})(function () {
    'use strict';

    const VERSION = '1.0.0';
    const STORAGE_KEY = 'ebsf-settings-v1';
    const ALLOWLIST_KEY = 'ebsf-allowlist-v1';

    const DEFAULTS = Object.freeze({
        enabled: true,
        enforceProcessor: true,
        enforceRam: true,
        enforceStorage: true,
        enforceYear: true,
        enforceScreen: true,
        hidePackagingAndAccessories: true,
        hidePartsAndRepair: true,
        hideWrongProduct: true,
        strictSelectedSpecs: false,
        showFiltered: false,
        customBlockedPhrases: ''
    });

    const UI = {
        buttonId: 'ebsf-toggle',
        panelId: 'ebsf-panel',
        badgeClass: 'ebsf-card-badge',
        hiddenClass: 'ebsf-hidden',
        shownFilteredClass: 'ebsf-shown-filtered'
    };

    const RE = {
        openInTabSuffix: /\s*opens? in a new window or tab\s*$/i,
        newListingPrefix: /^\s*new listing\s+/i,
        packaging: [
            /\bbox\s*only\b/i,
            /\bempty\s+(?:retail\s+)?box\b/i,
            /\bempty\s+packag(?:e|ing)\b/i,
            /\bpackag(?:e|ing)\s*only\b/i,
            /\bretail\s+box\s*only\b/i,
            /\boriginal\s+packag(?:e|ing)\s*only\b/i,
            /\b(?:macbook(?:\s+(?:air|pro))?)\s+(?:original\s+)?retail\s+box(?:\s+w\/?\s*manuals?)?\b/i,
            /\bno\s+(?:laptop|computer|device)\s+included\b/i,
            /\b(?:laptop|computer|device)\s+not\s+included\b/i
        ],
        accessoryForMacbook: [
            /\b(?:case|cover|sleeve|skin|shell|bag|charger|adapter|cable|dock|stand|screen protector|keyboard cover)\b.{0,40}\b(?:for|compatible\s+with)\b.{0,50}\bmacbook\b/i,
            /\b(?:lcd|display|screen|battery|logic\s*board|motherboard|keyboard|trackpad|top\s*case|bottom\s*case|fan|speaker|hinge|bezel)\b.{0,35}\b(?:for|compatible\s+with)\b.{0,50}\bmacbook\b/i,
            /^\s*(?:replacement\s+)?(?:lcd|display|screen|battery|logic\s*board|motherboard|keyboard|trackpad|top\s*case|bottom\s*case|fan|speaker|hinge|bezel)\b.{0,80}\bmacbook\b/i,
            /\bmacbook\b.{0,100}[-–—]\s*(?:track\s*pad|trackpad|logic\s*board|motherboard|lcd|display\s+assembly|screen\s+assembly|keyboard\s+assembly|battery)\b/i
        ],
        repair: [
            /\bparts?\s*only\b/i,
            /\bfor\s+parts\b/i,
            /\bas[-\s]?is\b/i,
            /\bdefective\b/i,
            /\bbroken\b/i,
            /\bnot\s+working\b/i,
            /\bno\s+power\b/i,
            /\bliquid\s+damage(?:d)?\b/i,
            /\bwater\s+damage(?:d)?\b/i,
            /\b(?:icloud|activation|mdm)\s+locked\b/i,
            /\bbad\s+screen\b/i,
            /\blines?\s+on\s+(?:the\s+)?screen\b/i,
            /\bcracked\s+(?:lcd|display|screen)\b/i,
            /\bbad\s+battery\b/i
        ],
        explicitIntel: /\b(?:intel|core\s+i[3579](?:[-\s]?\d{3,5}[a-z]{0,2})?|i[3579](?:[-\s]?\d{3,5}[a-z]{0,2})?|xeon)\b/i,
        explicitAmd: /\b(?:amd|ryzen)\b/i,
        otherAppleDevice: /\b(?:ipad|iphone|ipod|imac|mac\s*mini|mac\s*studio|apple\s*watch)\b/i,
        macbook: /\bmac\s*book\b/i
    };

    function decodeDeep(value) {
        let out = String(value == null ? '' : value).replace(/\+/g, ' ');
        for (let i = 0; i < 4; i += 1) {
            try {
                const next = decodeURIComponent(out);
                if (next === out) break;
                out = next;
            } catch (_) {
                break;
            }
        }
        return out;
    }

    function canonicalFacetKey(key) {
        return decodeDeep(key)
            .toLowerCase()
            .replace(/[_-]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function splitFacetValues(value) {
        return decodeDeep(value)
            .split('|')
            .map(v => decodeDeep(v).trim())
            .filter(Boolean);
    }

    function parseCapacityToGb(value) {
        const text = String(value).toLowerCase().replace(/,/g, '').trim();
        let m = text.match(/(\d+(?:\.\d+)?)\s*tb\b/i);
        if (m) return Math.round(parseFloat(m[1]) * 1000);
        m = text.match(/(\d+(?:\.\d+)?)\s*gb\b/i);
        if (m) return Math.round(parseFloat(m[1]));
        return null;
    }

    function normalizeProcessor(value) {
        const text = decodeDeep(value).toLowerCase().replace(/apple|chip|processor/g, ' ').replace(/\s+/g, ' ').trim();
        let m = text.match(/\bm\s*([1-9])\s*(ultra|max|pro)?\b/i);
        if (m) return `m${m[1]}${m[2] ? ' ' + m[2].toLowerCase() : ''}`;
        if (/\bintel\b|\bcore\s+i[3579]\b|\bxeon\b/i.test(text)) return 'intel';
        if (/\bamd\b|\bryzen\b/i.test(text)) return 'amd';
        return text || null;
    }

    function parseScreenRange(value) {
        const text = String(value).toLowerCase().replace(/inches|inch|in\./g, 'in').trim();
        let m = text.match(/(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)\s*in\b/);
        if (m) return { min: parseFloat(m[1]), max: parseFloat(m[2]), label: value };
        m = text.match(/less\s+than\s+(\d+(?:\.\d+)?)\s*in\b/);
        if (m) return { min: 0, max: parseFloat(m[1]) - 0.001, label: value };
        m = text.match(/(\d+(?:\.\d+)?)\s*in\b/);
        if (m) {
            const n = parseFloat(m[1]);
            return { min: n - 0.05, max: n + 0.05, label: value };
        }
        return null;
    }

    function parseActiveFacetsFromUrl(urlLike) {
        let url;
        try {
            url = urlLike instanceof URL ? urlLike : new URL(String(urlLike));
        } catch (_) {
            return emptyFacets();
        }

        const facets = emptyFacets();
        for (const [rawKey, rawValue] of url.searchParams.entries()) {
            addFacetValues(facets, canonicalFacetKey(rawKey), splitFacetValues(rawValue));
        }

        facets.query = decodeDeep(url.searchParams.get('_nkw') || '').trim();
        const conditions = splitFacetValues(url.searchParams.get('LH_ItemCondition') || '');
        facets.explicitPartsCondition = conditions.includes('7000');
        return facets;
    }

    function emptyFacets() {
        return {
            ram: new Set(),
            processor: new Set(),
            storage: new Set(),
            year: new Set(),
            screen: [],
            query: '',
            explicitPartsCondition: false
        };
    }

    function addFacetValues(facets, key, values) {
        if (key === 'ram size' || key === 'memory size' || key === 'ram') {
            for (const v of values) {
                const gb = parseCapacityToGb(v);
                if (gb != null) facets.ram.add(gb);
            }
        } else if (key === 'processor' || key === 'cpu') {
            for (const v of values) {
                const p = normalizeProcessor(v);
                if (p) facets.processor.add(p);
            }
        } else if (key === 'ssd capacity' || key === 'storage capacity') {
            for (const v of values) {
                const gb = parseCapacityToGb(v);
                if (gb != null) facets.storage.add(gb);
            }
        } else if (key === 'release year' || key === 'year') {
            for (const v of values) {
                const m = String(v).match(/\b(20\d{2}|19\d{2})\b/);
                if (m) facets.year.add(Number(m[1]));
            }
        } else if (key === 'screen size' || key === 'display size') {
            for (const v of values) {
                const range = parseScreenRange(v);
                if (range && !facets.screen.some(r => r.min === range.min && r.max === range.max)) facets.screen.push(range);
            }
        }
    }

    function parseActiveFacetsFromDom(doc) {
        const facets = emptyFacets();
        if (!doc || typeof doc.querySelectorAll !== 'function') return facets;
        const checked = doc.querySelectorAll('.x-refine__main__list input[type="checkbox"]:checked[aria-label], .x-refine__main__list--value input[type="checkbox"]:checked[aria-label]');
        for (const input of checked) {
            const row = input.closest?.('[name]');
            if (!row) continue;
            const key = canonicalFacetKey(row.getAttribute('name') || '');
            const value = input.getAttribute('aria-label') || '';
            addFacetValues(facets, key, [value]);
        }
        return facets;
    }

    function mergeFacets(primary, secondary) {
        const out = emptyFacets();
        for (const source of [primary, secondary]) {
            if (!source) continue;
            for (const v of source.ram || []) out.ram.add(v);
            for (const v of source.processor || []) out.processor.add(v);
            for (const v of source.storage || []) out.storage.add(v);
            for (const v of source.year || []) out.year.add(v);
            for (const r of source.screen || []) {
                if (!out.screen.some(x => x.min === r.min && x.max === r.max)) out.screen.push(r);
            }
            if (source.query) out.query = source.query;
            if (source.explicitPartsCondition) out.explicitPartsCondition = true;
        }
        return out;
    }

    function cleanTitle(text) {
        return String(text || '')
            .replace(RE.newListingPrefix, '')
            .replace(RE.openInTabSuffix, '')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function extractRamCandidates(text) {
        const s = String(text || '').replace(/,/g, ' ');
        const values = new Set();
        const explicitPatterns = [
            /\b(\d{1,3})\s*(?:gb|g)\s*(?:of\s+)?(?:ram|memory|unified\s+memory|unified|mem)\b/gi,
            /\b(?:ram|memory|unified\s+memory|unified|mem)\s*[:\-/]?\s*(\d{1,3})\s*(?:gb|g)\b/gi
        ];
        for (const re of explicitPatterns) {
            let m;
            while ((m = re.exec(s))) {
                const after = s.slice(re.lastIndex, Math.min(s.length, re.lastIndex + 18));
                // Avoid reading sequences like "8GB RAM 256GB SSD" as both 8 GB and 256 GB of RAM.
                if (/^\s*(?:ssd|hdd|storage|flash|drive|emmc)\b/i.test(after)) continue;
                values.add(Number(m[1]));
            }
        }

        // Laptop titles commonly omit the word RAM ("M1 16GB 512GB SSD").
        // Treat plausible memory capacities <= 192 GB as RAM unless the nearby text marks storage.
        const bare = /\b(4|6|8|12|16|18|24|32|36|48|64|96|128|192)\s*gb\b/gi;
        let m;
        while ((m = bare.exec(s))) {
            const start = Math.max(0, m.index - 24);
            const end = Math.min(s.length, bare.lastIndex + 28);
            const context = s.slice(start, end);
            const after = s.slice(bare.lastIndex, Math.min(s.length, bare.lastIndex + 20));
            const before = s.slice(start, m.index);
            if (/^\s*(?:ssd|hdd|storage|flash|drive|emmc)\b/i.test(after)) continue;
            if (/(?:ssd|hdd|storage|flash|drive|emmc)\s*[:\-/]?\s*$/i.test(before)) continue;
            if (/\b(?:ssd|hdd|storage|flash|drive|emmc)\b/i.test(context) && !/\b(?:ram|memory|mem|unified)\b/i.test(context)) {
                // If storage is the only nearby descriptor, avoid guessing.
                continue;
            }
            values.add(Number(m[1]));
        }

        // Common seller shorthand: "8G", "16G" (but not GHz/Gbps).
        const gOnly = /\b(4|6|8|12|16|18|24|32|36|48|64|96|128|192)\s*g\b(?!\s*(?:hz|bps))/gi;
        while ((m = gOnly.exec(s))) values.add(Number(m[1]));

        // Another common shorthand is "M1 8 256 SSD" or "16/512 SSD".
        const ramStorageTuple = /(?:^|\s)(4|8|12|16|18|24|32|36|48|64|96|128)\s*(?:\/|\s+)\s*(128|256|512|1024)\s*(?:gb\s*)?(?:ssd|storage)\b/gi;
        while ((m = ramStorageTuple.exec(s))) values.add(Number(m[1]));
        return values;
    }

    function extractProcessorCandidates(text) {
        const s = String(text || '').toLowerCase();
        const values = new Set();
        const apple = /\bm\s*([1-9])\s*(ultra|max|pro)?\b/gi;
        let m;
        while ((m = apple.exec(s))) {
            values.add(`m${m[1]}${m[2] ? ' ' + m[2].toLowerCase() : ''}`);
        }
        if (RE.explicitIntel.test(s)) values.add('intel');
        if (RE.explicitAmd.test(s)) values.add('amd');
        return values;
    }

    function extractStorageCandidates(title, subtitle) {
        const values = new Set();
        const combined = `${title || ''} ${subtitle || ''}`.replace(/,/g, ' ');
        let m;
        const tb = /\b(\d+(?:\.\d+)?)\s*tb\b/gi;
        while ((m = tb.exec(combined))) values.add(Math.round(parseFloat(m[1]) * 1000));

        const explicitGb = /\b(\d{2,4})\s*gb\s*(?:ssd|hdd|storage|flash|drive|emmc)\b/gi;
        while ((m = explicitGb.exec(combined))) values.add(Number(m[1]));

        const prefixGb = /\b(?:ssd|hdd|storage|flash|drive|emmc)\s*[:\-/]?\s*(\d{2,4})\s*gb\b/gi;
        while ((m = prefixGb.exec(combined))) values.add(Number(m[1]));

        const shorthandSsd = /\b(128|256|512|1024|2048|4096)\s*(?:gb\s*)?(?:ssd|storage)\b/gi;
        while ((m = shorthandSsd.exec(combined))) values.add(Number(m[1]));

        // eBay's subtitle often ends in a storage capacity: "2021 · 14 in · 512 GB".
        const subtitleCapacity = String(subtitle || '').match(/(?:^|·)\s*(128|256|512|1000|2000|4000)\s*gb\b/i);
        if (subtitleCapacity) values.add(Number(subtitleCapacity[1]));

        // Bare 128/256/512 GB values in titles are overwhelmingly storage, unless explicitly RAM/memory.
        const bareStorage = /\b(128|256|512)\s*gb\b/gi;
        while ((m = bareStorage.exec(title || ''))) {
            const context = String(title || '').slice(Math.max(0, m.index - 18), Math.min(String(title || '').length, bareStorage.lastIndex + 18));
            if (/\b(?:ram|memory|mem|unified)\b/i.test(context)) continue;
            values.add(Number(m[1]));
        }
        return values;
    }

    function extractYears(text) {
        const years = new Set();
        const re = /\b(20(?:0\d|1\d|2\d)|19\d{2})\b/g;
        let m;
        while ((m = re.exec(String(text || '')))) years.add(Number(m[1]));
        return years;
    }

    function extractScreenSizes(text) {
        const sizes = new Set();
        const s = String(text || '');
        const re = /\b(1[0-9](?:\.\d+)?)\s*(?:(?:[- ]?inch(?:es)?|in\.?)\b|["”])/gi;
        let m;
        while ((m = re.exec(s))) {
            const n = parseFloat(m[1]);
            if (n >= 10 && n <= 20) sizes.add(n);
        }
        return sizes;
    }

    function setIntersects(a, b) {
        for (const v of a) if (b.has(v)) return true;
        return false;
    }

    function anyMatches(text, patterns) {
        return patterns.some(re => re.test(text));
    }

    function isAppleSiliconOnlySelection(processors) {
        if (!processors || processors.size === 0) return false;
        let sawApple = false;
        for (const p of processors) {
            if (/^m[1-9](?:\s+(?:pro|max|ultra))?$/.test(p)) sawApple = true;
            else return false;
        }
        return sawApple;
    }

    function screenMatches(sizes, ranges) {
        for (const size of sizes) {
            for (const r of ranges) {
                if (size >= r.min && size <= r.max) return true;
            }
        }
        return false;
    }

    function parseCustomPhrases(raw) {
        return String(raw || '')
            .split(/[\n,]+/)
            .map(v => v.trim().toLowerCase())
            .filter(Boolean);
    }

    /**
     * Pure classifier, intentionally separated from DOM code so it can be tested.
     * listing: {title, subtitle, allText, id, href}
     */
    function classifyListing(listing, facets, settings, allowlist) {
        const reasons = [];
        const title = cleanTitle(listing.title || '');
        const subtitle = String(listing.subtitle || '').replace(/\s+/g, ' ').trim();
        const combined = `${title} ${subtitle}`.trim();
        const lower = combined.toLowerCase();

        if (!settings.enabled) return reasons;
        if (listing.id && allowlist && allowlist.has(String(listing.id))) return reasons;

        if (/^shop on ebay$/i.test(title) || /\/itm\/123456(?:\?|$)/.test(listing.href || '')) {
            reasons.push('placeholder result');
        }

        const custom = parseCustomPhrases(settings.customBlockedPhrases);
        for (const phrase of custom) {
            if (lower.includes(phrase)) {
                reasons.push(`blocked phrase: ${phrase}`);
                break;
            }
        }

        if (settings.hidePackagingAndAccessories) {
            if (anyMatches(title, RE.packaging)) {
                reasons.push('empty box / packaging only');
            } else if (anyMatches(title, RE.accessoryForMacbook)) {
                reasons.push('MacBook accessory / component');
            }
        }

        if (settings.hideWrongProduct && /\bmac\s*book\b/i.test(facets.query || '')) {
            if (!RE.macbook.test(title) && RE.otherAppleDevice.test(title)) {
                reasons.push('different Apple product');
            }
        }

        if (settings.hidePartsAndRepair && !facets.explicitPartsCondition) {
            if (anyMatches(combined, RE.repair)) reasons.push('parts / damaged / repair listing');
        }

        if (settings.enforceProcessor && facets.processor.size > 0) {
            const found = extractProcessorCandidates(title);
            if (found.size > 0) {
                if (!setIntersects(found, facets.processor)) {
                    reasons.push(`processor mismatch (${Array.from(found).join(', ')})`);
                }
            } else if (isAppleSiliconOnlySelection(facets.processor)) {
                // Apple says Apple-silicon MacBooks began with certain late-2020 models.
                // A MacBook explicitly dated 2019 or earlier therefore cannot satisfy an M-series filter.
                const years = extractYears(combined);
                if (years.size > 0 && [...years].every(y => y <= 2019) && RE.macbook.test(title)) {
                    reasons.push('pre-Apple-silicon MacBook');
                } else if (settings.strictSelectedSpecs) {
                    reasons.push('selected processor not stated');
                }
            } else if (settings.strictSelectedSpecs) {
                reasons.push('selected processor not stated');
            }
        }

        if (settings.enforceRam && facets.ram.size > 0) {
            const found = extractRamCandidates(title);
            if (found.size > 0) {
                if (!setIntersects(found, facets.ram)) {
                    reasons.push(`RAM mismatch (${Array.from(found).map(v => `${v} GB`).join(', ')})`);
                }
            } else if (settings.strictSelectedSpecs) {
                reasons.push('selected RAM not stated');
            }
        }

        if (settings.enforceStorage && facets.storage.size > 0) {
            const found = extractStorageCandidates(title, subtitle);
            if (found.size > 0 && !setIntersects(found, facets.storage)) {
                reasons.push(`storage mismatch (${Array.from(found).map(formatCapacity).join(', ')})`);
            }
        }

        if (settings.enforceYear && facets.year.size > 0) {
            const found = extractYears(`${title} ${subtitle}`);
            if (found.size > 0 && !setIntersects(found, facets.year)) {
                reasons.push(`year mismatch (${Array.from(found).join(', ')})`);
            }
        }

        if (settings.enforceScreen && facets.screen.length > 0) {
            const found = extractScreenSizes(`${title} ${subtitle}`);
            if (found.size > 0 && !screenMatches(found, facets.screen)) {
                reasons.push(`screen-size mismatch (${Array.from(found).join(', ')} in)`);
            }
        }

        return Array.from(new Set(reasons));
    }

    function formatCapacity(gb) {
        if (gb >= 1000 && gb % 1000 === 0) return `${gb / 1000} TB`;
        return `${gb} GB`;
    }

    function getListingFromCard(card) {
        const titleEl = card.querySelector('.s-card__title, .s-item__title, [role="heading"][aria-level="3"]');
        const subtitleEls = card.querySelectorAll('.s-card__subtitle, .s-item__subtitle, .SECONDARY_INFO, .s-item__condition');
        const linkEl = card.querySelector('a.s-card__link[href*="/itm/"], a.s-item__link[href*="/itm/"], a[href*="/itm/"]');
        const title = cleanTitle(titleEl ? titleEl.textContent : (linkEl ? linkEl.textContent : ''));
        const subtitle = Array.from(subtitleEls).map(el => el.textContent.trim()).filter(Boolean).join(' · ');
        const href = linkEl ? linkEl.href : '';
        let id = card.getAttribute('data-listingid') || '';
        if (!id && href) {
            const m = href.match(/\/itm\/(?:[^/?#]+\/)?(\d{8,15})(?:[/?#]|$)/i);
            if (m) id = m[1];
        }
        return { title, subtitle, href, id, allText: card.textContent || '' };
    }

    function collectCards() {
        const container = document.querySelector('.srp-river-results, #srp-river-results, .srp-results') || document;
        const found = new Set();
        const selectors = [
            'li.s-card',
            'li.s-item',
            'div.s-card[data-listingid]',
            '[data-listingid].s-card'
        ];
        for (const sel of selectors) {
            container.querySelectorAll(sel).forEach(card => {
                if (card.closest(`#${UI.panelId}`)) return;
                const listing = getListingFromCard(card);
                if (listing.title || listing.href || card.hasAttribute('data-listingid')) found.add(card);
            });
        }
        return Array.from(found);
    }

    function safeGetValue(key, fallback) {
        try {
            if (typeof GM_getValue === 'function') return GM_getValue(key, fallback);
        } catch (_) { /* ignore */ }
        try {
            const raw = localStorage.getItem(key);
            return raw == null ? fallback : JSON.parse(raw);
        } catch (_) {
            return fallback;
        }
    }

    function safeSetValue(key, value) {
        try {
            if (typeof GM_setValue === 'function') {
                GM_setValue(key, value);
                return;
            }
        } catch (_) { /* ignore */ }
        try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* ignore */ }
    }

    function loadSettings() {
        const stored = safeGetValue(STORAGE_KEY, {});
        return { ...DEFAULTS, ...(stored && typeof stored === 'object' ? stored : {}) };
    }

    function saveSettings(settings) {
        safeSetValue(STORAGE_KEY, settings);
    }

    function loadAllowlist() {
        const stored = safeGetValue(ALLOWLIST_KEY, []);
        return new Set(Array.isArray(stored) ? stored.map(String) : []);
    }

    function saveAllowlist(set) {
        safeSetValue(ALLOWLIST_KEY, Array.from(set));
    }

    function boot() {
        let settings = loadSettings();
        let allowlist = loadAllowlist();
        let facets = mergeFacets(parseActiveFacetsFromUrl(location.href), parseActiveFacetsFromDom(document));
        let scanTimer = null;
        let lastHref = location.href;
        let stats = { total: 0, hidden: 0, reasons: new Map() };

        injectStyles();
        createUi();

        if (typeof GM_registerMenuCommand === 'function') {
            GM_registerMenuCommand('Open eBay Sanity Filter', () => togglePanel(true));
            GM_registerMenuCommand('Rescan eBay results', () => scheduleScan(0));
        }

        patchHistory();
        window.addEventListener('ebsf:urlchange', onUrlMaybeChanged);
        window.addEventListener('popstate', onUrlMaybeChanged);

        const observerTarget = document.querySelector('.srp-river-results, #srp-river-results, .srp-results, main') || document.body;
        if (observerTarget) {
            const observer = new MutationObserver(mutations => {
                const hasExternalAddition = mutations.some(m => Array.from(m.addedNodes || []).some(n => {
                    if (n.nodeType !== 1) return false;
                    if (n.closest?.(`#${UI.panelId}`)) return false;
                    if (n.closest?.(`.${UI.badgeClass}`)) return false;
                    return true;
                }));
                if (hasExternalAddition) scheduleScan(120);
            });
            observer.observe(observerTarget, { childList: true, subtree: true });
        }

        scheduleScan(0);
        setTimeout(() => scheduleScan(0), 750);

        function onUrlMaybeChanged() {
            if (location.href === lastHref) return;
            lastHref = location.href;
            facets = mergeFacets(parseActiveFacetsFromUrl(location.href), parseActiveFacetsFromDom(document));
            scheduleScan(50);
        }

        function scheduleScan(delay) {
            clearTimeout(scanTimer);
            scanTimer = setTimeout(scan, delay);
        }

        function scan() {
            if (location.href !== lastHref) {
                lastHref = location.href;
                facets = mergeFacets(parseActiveFacetsFromUrl(location.href), parseActiveFacetsFromDom(document));
            } else {
                // Facets can update before/without a URL change, so use the checked sidebar controls as a fallback.
                facets = mergeFacets(parseActiveFacetsFromUrl(location.href), parseActiveFacetsFromDom(document));
            }
            const cards = collectCards();
            const reasonCounts = new Map();
            let hidden = 0;

            for (const card of cards) {
                const listing = getListingFromCard(card);
                const reasons = classifyListing(listing, facets, settings, allowlist);
                applyCardState(card, listing, reasons);
                if (reasons.length) {
                    hidden += 1;
                    for (const reason of reasons) reasonCounts.set(reason, (reasonCounts.get(reason) || 0) + 1);
                }
            }

            stats = { total: cards.length, hidden, reasons: reasonCounts };
            updateUi();
        }

        function applyCardState(card, listing, reasons) {
            const filtered = reasons.length > 0;
            card.classList.toggle(UI.hiddenClass, filtered && !settings.showFiltered);
            card.classList.toggle(UI.shownFilteredClass, filtered && settings.showFiltered);
            card.dataset.ebsfReasons = reasons.join(' | ');

            let badge = card.querySelector(`.${UI.badgeClass}`);
            if (!filtered || !settings.showFiltered) {
                if (badge) badge.remove();
                return;
            }

            if (!badge) {
                badge = document.createElement('div');
                badge.className = UI.badgeClass;
                const target = card.querySelector('.su-card-container__content, .s-item__info') || card;
                target.prepend(badge);
            }
            badge.textContent = `Filtered: ${reasons.join(' • ')}`;
            if (listing.id) {
                const keep = document.createElement('button');
                keep.type = 'button';
                keep.className = 'ebsf-keep';
                keep.textContent = 'Keep this listing';
                keep.addEventListener('click', ev => {
                    ev.preventDefault();
                    ev.stopPropagation();
                    allowlist.add(String(listing.id));
                    saveAllowlist(allowlist);
                    scheduleScan(0);
                });
                badge.appendChild(document.createTextNode(' '));
                badge.appendChild(keep);
            }
        }

        function createUi() {
            if (document.getElementById(UI.buttonId)) return;

            const button = document.createElement('button');
            button.id = UI.buttonId;
            button.type = 'button';
            button.addEventListener('click', () => togglePanel());
            document.body.appendChild(button);

            const panel = document.createElement('aside');
            panel.id = UI.panelId;
            panel.hidden = true;
            panel.innerHTML = `
                <div class="ebsf-head">
                    <div>
                        <strong>eBay Sanity Filter</strong>
                        <div class="ebsf-version">v${VERSION}</div>
                    </div>
                    <button type="button" class="ebsf-close" aria-label="Close">×</button>
                </div>
                <div id="ebsf-summary" class="ebsf-summary"></div>
                <div id="ebsf-facets" class="ebsf-facets"></div>
                <div class="ebsf-controls"></div>
                <label class="ebsf-text-label">Custom blocked phrases <span>(comma or new line)</span>
                    <textarea id="ebsf-custom" rows="3" placeholder="chromebook, read description"></textarea>
                </label>
                <div id="ebsf-reasons" class="ebsf-reasons"></div>
                <div class="ebsf-actions">
                    <button type="button" data-action="scan">Re-scan</button>
                    <button type="button" data-action="clear-allow">Clear kept listings</button>
                    <button type="button" data-action="reset">Reset settings</button>
                </div>`;
            document.body.appendChild(panel);

            panel.querySelector('.ebsf-close').addEventListener('click', () => togglePanel(false));
            panel.querySelector('[data-action="scan"]').addEventListener('click', () => scheduleScan(0));
            panel.querySelector('[data-action="clear-allow"]').addEventListener('click', () => {
                allowlist.clear();
                saveAllowlist(allowlist);
                scheduleScan(0);
            });
            panel.querySelector('[data-action="reset"]').addEventListener('click', () => {
                settings = { ...DEFAULTS };
                saveSettings(settings);
                buildControls();
                scheduleScan(0);
            });
            panel.querySelector('#ebsf-custom').addEventListener('input', ev => {
                settings.customBlockedPhrases = ev.target.value;
                saveSettings(settings);
                scheduleScan(180);
            });
            buildControls();
        }

        function buildControls() {
            const panel = document.getElementById(UI.panelId);
            if (!panel) return;
            const container = panel.querySelector('.ebsf-controls');
            container.textContent = '';

            const controls = [
                ['enabled', 'Filter results'],
                ['enforceProcessor', 'Enforce selected processor'],
                ['enforceRam', 'Enforce selected RAM'],
                ['enforceStorage', 'Enforce selected SSD/storage'],
                ['enforceYear', 'Enforce selected release year'],
                ['enforceScreen', 'Enforce selected screen size'],
                ['hidePackagingAndAccessories', 'Hide boxes, packaging & accessories'],
                ['hidePartsAndRepair', 'Hide parts / damaged / repair listings'],
                ['hideWrongProduct', 'Hide obvious wrong products'],
                ['strictSelectedSpecs', 'Strict: require selected processor & RAM to be stated'],
                ['showFiltered', 'Show filtered results (dimmed + reason)']
            ];

            for (const [key, labelText] of controls) {
                const label = document.createElement('label');
                label.className = 'ebsf-check';
                const input = document.createElement('input');
                input.type = 'checkbox';
                input.checked = Boolean(settings[key]);
                input.dataset.setting = key;
                input.addEventListener('change', () => {
                    settings[key] = input.checked;
                    saveSettings(settings);
                    scheduleScan(0);
                });
                const span = document.createElement('span');
                span.textContent = labelText;
                label.append(input, span);
                container.appendChild(label);
            }
            panel.querySelector('#ebsf-custom').value = settings.customBlockedPhrases || '';
        }

        function updateUi() {
            const button = document.getElementById(UI.buttonId);
            if (button) {
                button.textContent = settings.enabled ? `Sanity: ${stats.hidden} hidden` : 'Sanity: off';
                button.classList.toggle('ebsf-off', !settings.enabled);
            }
            const panel = document.getElementById(UI.panelId);
            if (!panel) return;

            panel.querySelector('#ebsf-summary').textContent = `${stats.hidden} of ${stats.total} result cards filtered`;
            const facetsEl = panel.querySelector('#ebsf-facets');
            facetsEl.textContent = '';
            const facetLines = describeFacets(facets);
            if (!facetLines.length) {
                facetsEl.textContent = 'No supported eBay facets detected in the URL. Junk rules still apply.';
            } else {
                const title = document.createElement('div');
                title.className = 'ebsf-facet-title';
                title.textContent = 'Detected eBay filters';
                facetsEl.appendChild(title);
                for (const line of facetLines) {
                    const div = document.createElement('div');
                    div.textContent = line;
                    facetsEl.appendChild(div);
                }
            }

            const reasonsEl = panel.querySelector('#ebsf-reasons');
            reasonsEl.textContent = '';
            const sorted = Array.from(stats.reasons.entries()).sort((a, b) => b[1] - a[1]);
            if (sorted.length) {
                const heading = document.createElement('div');
                heading.className = 'ebsf-facet-title';
                heading.textContent = 'Why results were filtered';
                reasonsEl.appendChild(heading);
                for (const [reason, count] of sorted) {
                    const row = document.createElement('div');
                    row.className = 'ebsf-reason-row';
                    const text = document.createElement('span');
                    text.textContent = reason;
                    const num = document.createElement('b');
                    num.textContent = String(count);
                    row.append(text, num);
                    reasonsEl.appendChild(row);
                }
            }
        }

        function togglePanel(force) {
            const panel = document.getElementById(UI.panelId);
            if (!panel) return;
            panel.hidden = typeof force === 'boolean' ? !force : !panel.hidden;
            if (!panel.hidden) updateUi();
        }
    }

    function describeFacets(facets) {
        const lines = [];
        if (facets.processor.size) lines.push(`Processor: ${Array.from(facets.processor).join(', ')}`);
        if (facets.ram.size) lines.push(`RAM: ${Array.from(facets.ram).sort((a, b) => a - b).map(v => `${v} GB`).join(', ')}`);
        if (facets.storage.size) lines.push(`Storage: ${Array.from(facets.storage).sort((a, b) => a - b).map(formatCapacity).join(', ')}`);
        if (facets.year.size) lines.push(`Year: ${Array.from(facets.year).sort().join(', ')}`);
        if (facets.screen.length) lines.push(`Screen: ${facets.screen.map(r => r.label).join(', ')}`);
        return lines;
    }

    function patchHistory() {
        if (window.__ebsfHistoryPatched) return;
        window.__ebsfHistoryPatched = true;
        for (const name of ['pushState', 'replaceState']) {
            const original = history[name];
            if (typeof original !== 'function') continue;
            history[name] = function (...args) {
                const result = original.apply(this, args);
                window.dispatchEvent(new Event('ebsf:urlchange'));
                return result;
            };
        }
    }

    function injectStyles() {
        if (document.getElementById('ebsf-style')) return;
        const style = document.createElement('style');
        style.id = 'ebsf-style';
        style.textContent = `
            .${UI.hiddenClass} { display: none !important; }
            .${UI.shownFilteredClass} { opacity: .42 !important; filter: grayscale(.45); }
            .${UI.badgeClass} {
                box-sizing: border-box; margin: 0 0 8px; padding: 6px 8px; border-radius: 6px;
                border: 1px solid #9a3412; background: #fff7ed; color: #7c2d12;
                font: 600 12px/1.35 Arial, sans-serif;
            }
            .${UI.badgeClass} .ebsf-keep {
                margin-left: 6px; border: 1px solid currentColor; border-radius: 5px; background: transparent;
                color: inherit; padding: 2px 6px; cursor: pointer; font: inherit;
            }
            #${UI.buttonId} {
                position: fixed; right: 18px; bottom: 18px; z-index: 2147483645;
                border: 1px solid #3665f3; border-radius: 999px; background: #3665f3; color: white;
                padding: 9px 13px; box-shadow: 0 4px 18px rgba(0,0,0,.22); cursor: pointer;
                font: 700 13px/1.2 Arial, sans-serif;
            }
            #${UI.buttonId}.ebsf-off { background: #555; border-color: #555; }
            #${UI.panelId} {
                position: fixed; right: 18px; bottom: 62px; z-index: 2147483646; box-sizing: border-box;
                width: min(390px, calc(100vw - 24px)); max-height: min(760px, calc(100vh - 90px)); overflow: auto;
                border: 1px solid #c7c7c7; border-radius: 12px; background: #fff; color: #111;
                padding: 14px; box-shadow: 0 12px 38px rgba(0,0,0,.28); font: 13px/1.35 Arial, sans-serif;
            }
            #${UI.panelId}[hidden] { display: none !important; }
            #${UI.panelId} .ebsf-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
            #${UI.panelId} .ebsf-head strong { font-size: 16px; }
            #${UI.panelId} .ebsf-version { color: #666; font-size: 11px; margin-top: 2px; }
            #${UI.panelId} .ebsf-close { border: 0; background: transparent; font-size: 24px; line-height: 20px; cursor: pointer; padding: 0 2px; }
            #${UI.panelId} .ebsf-summary { font-weight: 700; margin: 8px 0; }
            #${UI.panelId} .ebsf-facets, #${UI.panelId} .ebsf-reasons { margin: 10px 0; padding: 9px; border-radius: 8px; background: #f7f7f7; }
            #${UI.panelId} .ebsf-facet-title { font-weight: 700; margin-bottom: 4px; }
            #${UI.panelId} .ebsf-controls { display: grid; gap: 5px; margin: 10px 0; }
            #${UI.panelId} .ebsf-check { display: flex; align-items: flex-start; gap: 8px; cursor: pointer; }
            #${UI.panelId} .ebsf-check input { margin-top: 2px; }
            #${UI.panelId} .ebsf-text-label { display: grid; gap: 5px; margin: 10px 0; font-weight: 700; }
            #${UI.panelId} .ebsf-text-label span { color: #666; font-weight: 400; }
            #${UI.panelId} textarea { width: 100%; resize: vertical; box-sizing: border-box; padding: 7px; border: 1px solid #aaa; border-radius: 6px; font: inherit; }
            #${UI.panelId} .ebsf-reason-row { display: flex; justify-content: space-between; gap: 12px; }
            #${UI.panelId} .ebsf-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
            #${UI.panelId} .ebsf-actions button { border: 1px solid #888; border-radius: 6px; background: #fff; padding: 5px 8px; cursor: pointer; font: inherit; }
            @media (prefers-color-scheme: dark) {
                #${UI.panelId} { background: #1f1f1f; color: #eee; border-color: #555; }
                #${UI.panelId} .ebsf-facets, #${UI.panelId} .ebsf-reasons { background: #2b2b2b; }
                #${UI.panelId} .ebsf-version, #${UI.panelId} .ebsf-text-label span { color: #aaa; }
                #${UI.panelId} textarea, #${UI.panelId} .ebsf-actions button { background: #262626; color: #eee; border-color: #777; }
                .${UI.badgeClass} { background: #3b2118; color: #fed7aa; border-color: #c2410c; }
            }
        `;
        document.head.appendChild(style);
    }

    return {
        VERSION,
        DEFAULTS,
        decodeDeep,
        parseActiveFacetsFromUrl,
        parseActiveFacetsFromDom,
        mergeFacets,
        normalizeProcessor,
        extractRamCandidates,
        extractProcessorCandidates,
        extractStorageCandidates,
        extractYears,
        extractScreenSizes,
        classifyListing,
        cleanTitle,
        formatCapacity,
        boot
    };
});
