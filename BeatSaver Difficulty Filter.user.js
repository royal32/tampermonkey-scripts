// ==UserScript==
// @name         BeatSaver Difficulty Filter
// @namespace    https://github.com/royal32/tampermonkey-scripts
// @version      1.8.0
// @description  Adds a difficulty range filter to BeatSaver map listings using only labels already present on the page.
// @author       Seth
// @homepageURL  https://github.com/royal32/tampermonkey-scripts
// @supportURL   https://github.com/royal32/tampermonkey-scripts/issues
// @updateURL    https://raw.githubusercontent.com/royal32/tampermonkey-scripts/main/BeatSaver%20Difficulty%20Filter.user.js
// @downloadURL  https://raw.githubusercontent.com/royal32/tampermonkey-scripts/main/BeatSaver%20Difficulty%20Filter.user.js
// @match        https://beatsaver.com/*
// @run-at       document-idle
// @grant        GM_addStyle
// ==/UserScript==

(function () {
  "use strict";

  const DIFFICULTIES = [
    { label: "Easy", value: 0 },
    { label: "Normal", value: 1 },
    { label: "Hard", value: 2 },
    { label: "Expert", value: 3 },
    { label: "Expert+", value: 4 },
  ];

  const state = {
    min: Number(localStorage.getItem("bsdf-min") ?? 0),
    max: Number(localStorage.getItem("bsdf-max") ?? 4),
    hide: localStorage.getItem("bsdf-hide") === "true",
    enabled: localStorage.getItem("bsdf-enabled") !== "false",
  };

  let observer = null;
  let scanTimer = null;

  GM_addStyle(`
    #bsdf-panel {
      position: fixed;
      right: 16px;
      bottom: 16px;
      z-index: 999999;
      background: rgba(24, 24, 28, 0.96);
      color: #fff;
      border: 1px solid rgba(255,255,255,0.18);
      border-radius: 12px;
      padding: 12px;
      width: 245px;
      font: 13px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      box-shadow: 0 8px 28px rgba(0,0,0,0.35);
    }

    #bsdf-panel strong {
      display: block;
      margin-bottom: 8px;
      font-size: 14px;
    }

    #bsdf-panel label {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin: 7px 0;
    }

    #bsdf-panel select,
    #bsdf-panel input[type="checkbox"] {
      accent-color: #8ab4ff;
    }

    #bsdf-panel select {
      background: #111;
      color: #fff;
      border: 1px solid rgba(255,255,255,0.25);
      border-radius: 7px;
      padding: 3px 6px;
    }

    .bsdf-greyed {
      opacity: 0.28 !important;
      filter: grayscale(1) !important;
      transition: opacity 120ms ease, filter 120ms ease;
    }

    .bsdf-hidden {
      display: none !important;
    }
  `);

  function makePanel() {
    if (document.querySelector("#bsdf-panel")) return;

    const panel = document.createElement("div");
    panel.id = "bsdf-panel";

    panel.innerHTML = `
      <strong>Difficulty Filter</strong>

      <label>
        Enabled
        <input id="bsdf-enabled" type="checkbox" ${state.enabled ? "checked" : ""}>
      </label>

      <label>
        Minimum
        <select id="bsdf-min">
          ${DIFFICULTIES.map(d => `<option value="${d.value}">${d.label}</option>`).join("")}
        </select>
      </label>

      <label>
        Maximum
        <select id="bsdf-max">
          ${DIFFICULTIES.map(d => `<option value="${d.value}">${d.label}</option>`).join("")}
        </select>
      </label>

      <label>
        Hide non-matches
        <input id="bsdf-hide" type="checkbox" ${state.hide ? "checked" : ""}>
      </label>
    `;

    document.body.appendChild(panel);

    const min = panel.querySelector("#bsdf-min");
    const max = panel.querySelector("#bsdf-max");
    const hide = panel.querySelector("#bsdf-hide");
    const enabled = panel.querySelector("#bsdf-enabled");

    min.value = String(state.min);
    max.value = String(state.max);

    function update() {
      state.min = Number(min.value);
      state.max = Number(max.value);

      if (state.min > state.max) {
        [state.min, state.max] = [state.max, state.min];
        min.value = String(state.min);
        max.value = String(state.max);
      }

      state.hide = hide.checked;
      state.enabled = enabled.checked;

      localStorage.setItem("bsdf-min", String(state.min));
      localStorage.setItem("bsdf-max", String(state.max));
      localStorage.setItem("bsdf-hide", String(state.hide));
      localStorage.setItem("bsdf-enabled", String(state.enabled));

      scan();
    }

    min.addEventListener("change", update);
    max.addEventListener("change", update);
    hide.addEventListener("change", update);
    enabled.addEventListener("change", update);
  }

  function getMapKeyFromHref(href) {
    const match = String(href || "").match(/\/maps\/([0-9a-fA-F]+)/);
    return match ? match[1].toLowerCase() : null;
  }

  function getDistinctMapKeys(el) {
    const keys = new Set();

    el.querySelectorAll?.('a[href*="/maps/"]').forEach(anchor => {
      const key = getMapKeyFromHref(anchor.href);
      if (key) keys.add(key);
    });

    return keys;
  }

  function getMapAnchors() {
    const seen = new Set();

    return [...document.querySelectorAll('a[href*="/maps/"]')]
      .filter(anchor => {
        const key = getMapKeyFromHref(anchor.href);
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }

  function normalizeText(text) {
    return String(text || "")
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function getReadableContent(root) {
    const parts = [];

    function collect(el) {
      if (!(el instanceof HTMLElement)) return;
      if (el.id === "bsdf-panel" || el.closest("#bsdf-panel")) return;

      parts.push(el.textContent || "");

      for (const attr of [
        "aria-label",
        "title",
        "alt",
        "class",
        "data-difficulty",
        "data-level",
      ]) {
        const value = el.getAttribute(attr);
        if (value) parts.push(value);
      }
    }

    collect(root);
    root.querySelectorAll?.("*").forEach(collect);

    return normalizeText(parts.join(" "));
  }

  function extractDifficultiesFromElement(el) {
    const found = new Set();
    let text = getReadableContent(el);

    if (/\bexpert\s*\+|\bexpertplus\b|\bexpert plus\b/.test(text)) {
      found.add(4);
    }

    text = text
      .replace(/\bexpert\s*\+/g, "")
      .replace(/\bexpertplus\b/g, "")
      .replace(/\bexpert plus\b/g, "");

    if (/\beasy\b/.test(text)) found.add(0);
    if (/\bnormal\b/.test(text)) found.add(1);
    if (/\bhard\b/.test(text)) found.add(2);
    if (/\bexpert\b/.test(text)) found.add(3);

    return found;
  }

  function findWholeSongCard(anchor) {
    const key = getMapKeyFromHref(anchor.href);
    let bestSingleMapAncestor = anchor;

    let current = anchor;

    for (let i = 0; i < 20 && current && current !== document.body; i++) {
      if (!(current instanceof HTMLElement)) break;

      const currentKeys = getDistinctMapKeys(current);

      if (currentKeys.size === 1 && currentKeys.has(key)) {
        bestSingleMapAncestor = current;
      }

      const parent = current.parentElement;
      if (!parent || parent === document.body || parent === document.documentElement) {
        break;
      }

      const parentKeys = getDistinctMapKeys(parent);

      // This is the important part:
      // once the parent contains multiple different maps, current is the whole card/list item.
      if (parentKeys.size > 1 && parentKeys.has(key)) {
        return bestSingleMapAncestor;
      }

      current = parent;
    }

    return bestSingleMapAncestor;
  }

  function matchesFilter(difficulties) {
    if (!state.enabled) return true;
    if (!difficulties.size) return true;

    for (const difficulty of difficulties) {
      if (difficulty >= state.min && difficulty <= state.max) {
        return true;
      }
    }

    return false;
  }

  function setClass(el, className, shouldHave) {
    if (!el) return;

    if (shouldHave && !el.classList.contains(className)) {
      el.classList.add(className);
    } else if (!shouldHave && el.classList.contains(className)) {
      el.classList.remove(className);
    }
  }

  function clearDeadClasses(activeCards) {
    document.querySelectorAll("[data-bsdf-card='1']").forEach(card => {
      if (!activeCards.has(card)) {
        card.classList.remove("bsdf-greyed", "bsdf-hidden");
        delete card.dataset.bsdfCard;
      }
    });
  }

  function scan() {
    const activeCards = new Set();

    for (const anchor of getMapAnchors()) {
      const card = findWholeSongCard(anchor);
      if (!card) continue;

      activeCards.add(card);

      const difficulties = extractDifficultiesFromElement(card);
      const shouldMatch = matchesFilter(difficulties);

      const shouldHide = state.enabled && !shouldMatch && state.hide;
      const shouldGrey = state.enabled && !shouldMatch && !state.hide;

      setClass(card, "bsdf-hidden", shouldHide);
      setClass(card, "bsdf-greyed", shouldGrey);

      card.dataset.bsdfCard = "1";
    }

    clearDeadClasses(activeCards);
  }

  function scheduleScan() {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(scan, 250);
  }

  function startObserver() {
    if (observer) observer.disconnect();

    observer = new MutationObserver(mutations => {
      for (const mutation of mutations) {
        if (mutation.type !== "childList") continue;

        const meaningful = [...mutation.addedNodes, ...mutation.removedNodes].some(node => {
          if (!(node instanceof HTMLElement)) return false;
          if (node.id === "bsdf-panel") return false;
          if (node.closest?.("#bsdf-panel")) return false;
          return true;
        });

        if (meaningful) {
          scheduleScan();
          return;
        }
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  makePanel();
  scan();
  startObserver();

  setTimeout(scan, 500);
  setTimeout(scan, 1500);
  setTimeout(scan, 3000);
})();
