// ==UserScript==
// @name         eBay Best Offer Top Tab
// @namespace    https://openai.com/
// @version      1.0.0
// @description  Adds a Best Offer tab beside All, Auction, and Buy It Now on eBay search result pages.
// @author       OpenAI
// @match        https://www.ebay.com/sch/*
// @match        https://ebay.com/sch/*
// @include      /^https?:\/\/(?:www\.)?ebay\.[^/]+\/sch\/.*$/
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
    const TAB_ATTR = 'data-ebbot-best-offer-tab';
    const FORMAT_PARAMS = Object.freeze(['LH_All', 'LH_Auction', 'LH_BIN', 'LH_BO']);

    function makeBestOfferUrl(urlLike) {
        let url;
        try {
            url = urlLike instanceof URL ? new URL(urlLike.href) : new URL(String(urlLike));
        } catch (_) {
            return String(urlLike || '');
        }
        for (const key of FORMAT_PARAMS) url.searchParams.delete(key);
        url.searchParams.set('LH_BO', '1');
        return url.href;
    }

    function selectedFormatParam(urlLike) {
        try {
            const url = urlLike instanceof URL ? urlLike : new URL(String(urlLike));
            if (url.searchParams.get('LH_BO') === '1') return 'LH_BO';
            if (url.searchParams.get('LH_Auction') === '1') return 'LH_Auction';
            if (url.searchParams.get('LH_BIN') === '1') return 'LH_BIN';
            if (url.searchParams.get('LH_All') === '1') return 'LH_All';
            return null;
        } catch (_) {
            return null;
        }
    }

    function isBestOfferUrl(urlLike) {
        return selectedFormatParam(urlLike) === 'LH_BO';
    }

    function linkHasFormatParam(link, param) {
        if (!link || !link.getAttribute) return false;
        const href = link.getAttribute('href') || '';
        try {
            return new URL(href, location.href).searchParams.get(param) === '1';
        } catch (_) {
            return new RegExp(`(?:[?&])${param}=1(?:[&#]|$)`).test(href);
        }
    }

    function findFormatTabList(doc) {
        if (!doc || typeof doc.querySelectorAll !== 'function') return null;
        const preferred = doc.querySelector('.srp-format-tabs .fake-tabs__items');
        if (preferred) return preferred;

        const lists = doc.querySelectorAll('ul.fake-tabs__items, ul');
        for (const list of lists) {
            const links = Array.from(list.querySelectorAll(':scope > li > a[href], a[href]'));
            const hasAuction = links.some(link => linkHasFormatParam(link, 'LH_Auction'));
            const hasBin = links.some(link => linkHasFormatParam(link, 'LH_BIN'));
            if (hasAuction && hasBin) return list;
        }
        return null;
    }

    function inferClasses(list) {
        const firstLi = list && list.querySelector ? list.querySelector(':scope > li') : null;
        const firstSpan = firstLi && firstLi.querySelector ? firstLi.querySelector('a > span') : null;
        return {
            itemClass: (firstLi && firstLi.className) || 'fake-tabs__item',
            labelClass: (firstSpan && firstSpan.className) || 'srp-format-tabs-h2'
        };
    }

    function removeStaleInjectedTabs(doc, keep) {
        if (!doc || typeof doc.querySelectorAll !== 'function') return;
        for (const el of doc.querySelectorAll(`[${TAB_ATTR}]`)) {
            if (el !== keep) el.remove();
        }
    }

    function ensureBestOfferTab(doc, href) {
        const list = findFormatTabList(doc);
        if (!list) return false;

        const offerItems = Array.from(list.children).filter(child =>
            linkHasFormatParam(child.querySelector?.(':scope > a[href]'), 'LH_BO')
        );
        let item = offerItems.find(child => !child.hasAttribute(TAB_ATTR)) ||
            offerItems[0] ||
            list.querySelector(`:scope > li[${TAB_ATTR}]`);
        const isNative = Boolean(item && !item.hasAttribute(TAB_ATTR));

        if (!item) {
            const classes = inferClasses(list);
            item = doc.createElement('li');
            item.className = classes.itemClass
                .split(/\s+/)
                .filter(Boolean)
                .filter(name => name !== 'fake-tabs__item--current')
                .join(' ') || 'fake-tabs__item';

            const link = doc.createElement('a');
            const label = doc.createElement('span');
            label.className = classes.labelClass;
            link.appendChild(label);
            item.appendChild(link);
            list.appendChild(item);
        }

        item.setAttribute(TAB_ATTR, '1');
        removeStaleInjectedTabs(doc, item);

        const selected = isBestOfferUrl(href);
        const link = item.querySelector(':scope > a') || item.querySelector('a');
        const label = link && (link.querySelector(':scope > span') || link.querySelector('span'));
        if (!link || !label) return false;

        label.textContent = 'Best Offer';
        link.href = makeBestOfferUrl(href);

        if (!isNative) {
            link.removeAttribute('_sp');
            for (const attr of Array.from(link.attributes || [])) {
                if (/^data-s-/i.test(attr.name) || attr.name === 'data-track') link.removeAttribute(attr.name);
            }
        }

        const activeParam = selectedFormatParam(href);
        for (const sibling of Array.from(list.children)) {
            const siblingLink = sibling.querySelector?.(':scope > a');
            let current = false;
            if (sibling === item) {
                current = activeParam === 'LH_BO';
            } else if (activeParam === 'LH_Auction') {
                current = linkHasFormatParam(siblingLink, 'LH_Auction');
            } else if (activeParam === 'LH_BIN') {
                current = linkHasFormatParam(siblingLink, 'LH_BIN');
            } else if (activeParam === 'LH_All' || activeParam === null) {
                current = linkHasFormatParam(siblingLink, 'LH_All');
            }
            sibling.classList?.toggle('fake-tabs__item--current', current);
            if (siblingLink) {
                if (current) siblingLink.setAttribute('aria-current', 'page');
                else siblingLink.removeAttribute('aria-current');
            }
        }

        if (selected) {
            label.setAttribute('aria-label', 'Best Offer selected');
            label.setAttribute('role', 'text');
        } else {
            label.removeAttribute('aria-label');
            label.removeAttribute('role');
        }

        return true;
    }

    function boot() {
        let timer = null;
        let lastHref = location.href;

        function schedule(delay = 0) {
            clearTimeout(timer);
            timer = setTimeout(render, delay);
        }

        function render() {
            lastHref = location.href;
            ensureBestOfferTab(document, location.href);
        }

        function onPossibleNavigation() {
            if (location.href !== lastHref) schedule(0);
        }

        patchHistory();
        window.addEventListener('ebbot:urlchange', onPossibleNavigation);
        window.addEventListener('popstate', () => schedule(0));
        window.addEventListener('pageshow', () => schedule(0));

        const observer = new MutationObserver(mutations => {
            const relevant = mutations.some(mutation => {
                const injectedRemoved = Array.from(mutation.removedNodes || []).some(node =>
                    node.nodeType === 1 && (node.matches?.(`[${TAB_ATTR}]`) || node.querySelector?.(`[${TAB_ATTR}]`))
                );
                if (injectedRemoved) return true;

                return Array.from(mutation.addedNodes || []).some(node => {
                    if (node.nodeType !== 1) return false;
                    if (node.matches?.(`[${TAB_ATTR}]`) || node.closest?.(`[${TAB_ATTR}]`)) return false;
                    return node.matches?.('.srp-format-tabs, .fake-tabs__items') ||
                        node.querySelector?.('.srp-format-tabs, .fake-tabs__items, a[href*="LH_Auction=1"], a[href*="LH_BIN=1"]');
                });
            });
            if (relevant) schedule(40);
        });

        if (document.body) observer.observe(document.body, { childList: true, subtree: true });

        setInterval(() => {
            if (location.href !== lastHref || !document.querySelector(`[${TAB_ATTR}]`)) schedule(0);
        }, 2500);

        schedule(0);
        setTimeout(() => schedule(0), 500);
        setTimeout(() => schedule(0), 1500);
    }

    function patchHistory() {
        if (window.__ebbotHistoryPatched) return;
        window.__ebbotHistoryPatched = true;
        for (const name of ['pushState', 'replaceState']) {
            const original = history[name];
            if (typeof original !== 'function') continue;
            history[name] = function (...args) {
                const result = original.apply(this, args);
                window.dispatchEvent(new Event('ebbot:urlchange'));
                return result;
            };
        }
    }

    return {
        VERSION,
        FORMAT_PARAMS,
        makeBestOfferUrl,
        selectedFormatParam,
        isBestOfferUrl,
        findFormatTabList,
        ensureBestOfferTab,
        boot
    };
});
