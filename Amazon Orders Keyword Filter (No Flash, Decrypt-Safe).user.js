// ==UserScript==
// @name         Amazon Orders Keyword Filter (No Flash, Decrypt-Safe)
// @namespace    https://github.com/royal32/tampermonkey-scripts
// @version      1.0.0
// @description  Remove orders containing keywords without flashing unfiltered content; wait for CSD decrypt.
// @author       Seth
// @homepageURL  https://github.com/royal32/tampermonkey-scripts
// @supportURL   https://github.com/royal32/tampermonkey-scripts/issues
// @updateURL    https://raw.githubusercontent.com/royal32/tampermonkey-scripts/main/Amazon%20Orders%20Keyword%20Filter%20(No%20Flash%2C%20Decrypt-Safe).user.js
// @downloadURL  https://raw.githubusercontent.com/royal32/tampermonkey-scripts/main/Amazon%20Orders%20Keyword%20Filter%20(No%20Flash%2C%20Decrypt-Safe).user.js
// @match        *://www.amazon.com/your-orders*
// @match        *://www.amazon.com/your-orders/orders*
// @match        *://smile.amazon.com/your-orders*
// @match        *://*.amazon.*/*your-orders*
// @match        https://www.amazon.com/gp/css/order-history*
// @match        https://www.amazon.com/your-orders/orders*
// @run-at       document-start
// @grant        GM_addStyle
// ==/UserScript==

(function() {
  'use strict';

  // ✅ EDIT ME: keywords to filter (case-insensitive, phrase-safe, single quoted, comma-separated)
  const KEYWORDS = [
    'key', 
    'words', 
    'go', 
    'here'
  ].filter(Boolean);

  if (!KEYWORDS.length) return;

  // Hide the orders area & cards immediately to prevent flashes
  const initialCSS = `
    .js-yo-main-content { visibility: hidden !important; }
    .order-card { visibility: hidden !important; }
  `;
  if (typeof GM_addStyle === 'function') GM_addStyle(initialCSS);
  else {
    const style = document.createElement('style');
    style.textContent = initialCSS;
    document.documentElement.appendChild(style);
  }

  const containerSel = '.js-yo-main-content';
  const cardSel = '.order-card';

  // --- Matching helpers (word-boundary regex to avoid accidental substrings) ---
  const escapeRegExp = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matchers = KEYWORDS.map(k => new RegExp(`\\b${escapeRegExp(k)}\\b`, 'i'));

  const getSafeText = (el) => {
    // Clone and strip scripts/styles/noscripts to avoid matching ciphertext or code
    const clone = el.cloneNode(true);
    clone.querySelectorAll('script, style, noscript').forEach(n => n.remove());
    return (clone.textContent || '').toLowerCase();
  };

  const containsKeyword = el => {
    const t = getSafeText(el);
    return matchers.some(rx => rx.test(t));
  };

  // A card is "ready" once CSD has decrypted it (i.e., the encrypted <script> is gone)
  const isDecrypted = card => !card.querySelector('.csd-encrypted-sensitive script');

  const showInline = el => el.style.setProperty('visibility', 'visible', 'important');

  const approved = new WeakSet();

  const processCard = (card) => {
    if (!card || approved.has(card)) return;

    // Skip until decrypted to avoid matching against ciphertext
    if (!isDecrypted(card)) return;

    if (containsKeyword(card)) {
      card.remove();
      return;
    }
    showInline(card);         // allowed card: make it visible
    approved.add(card);
  };

  const processAll = root =>
    root.querySelectorAll(cardSel).forEach(processCard);

  const revealContainer = () => {
    const main = document.querySelector(containerSel);
    if (main) main.style.setProperty('visibility', 'visible', 'important');
  };

  const setup = () => {
    const main = document.querySelector(containerSel);
    if (!main) return;

    // Initial pass (only shows cards that are already decrypted & clean)
    processAll(main);
    // Show the container; undecrypted cards remain hidden until processed
    revealContainer();

    // Observe for (a) new cards and (b) decrypts that replace the script with real content
    const obs = new MutationObserver(muts => {
      for (const m of muts) {
        if (m.type === 'childList') {
          m.addedNodes.forEach(node => {
            if (!(node instanceof Element)) return;

            if (node.matches?.(cardSel)) {
              // Decrypt may happen microtasks later; defer processing
              queueMicrotask(() => processCard(node));
            }
            node.querySelectorAll?.(cardSel).forEach(c =>
              queueMicrotask(() => processCard(c))
            );

            // If an existing card's CSD block changed (decrypt finished), reprocess the card
            if (node.matches?.('.csd-encrypted-sensitive') || node.querySelector?.('.csd-encrypted-sensitive')) {
              const parentCard = node.closest?.(cardSel);
              if (parentCard) queueMicrotask(() => processCard(parentCard));
            }
          });
        } else if (m.type === 'characterData') {
          const card = m.target.parentElement?.closest?.(cardSel);
          if (card) processCard(card);
        }
      }
    });
    obs.observe(main, { subtree: true, childList: true, characterData: true });

    // Safety re-checks to catch slower decrypts
    setTimeout(() => processAll(main), 400);
    setTimeout(() => processAll(main), 1200);
    setTimeout(() => processAll(main), 2500);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setup, { once: true });
  } else {
    setup();
  }
})();
