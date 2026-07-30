// ==UserScript==
// @name         BeatSaver Card Click = OneClick Install
// @namespace    https://github.com/royal32/tampermonkey-scripts
// @version      1.0.0
// @description  Click anywhere on a BeatSaver song card to trigger its OneClick install button.
// @author       Seth
// @homepageURL  https://github.com/royal32/tampermonkey-scripts
// @supportURL   https://github.com/royal32/tampermonkey-scripts/issues
// @updateURL    https://raw.githubusercontent.com/royal32/tampermonkey-scripts/main/BeatSaver%20Card%20Click%20%3D%20OneClick%20Install.user.js
// @downloadURL  https://raw.githubusercontent.com/royal32/tampermonkey-scripts/main/BeatSaver%20Card%20Click%20%3D%20OneClick%20Install.user.js
// @match        https://beatsaver.com/*
// @match        https://www.beatsaver.com/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(() => {
  "use strict";

  /*
    What this does:
    - When you click a BeatSaver song/list card, it finds the card's existing OneClick install link/button.
    - Then it programmatically clicks that OneClick control.
    - It does NOT override clicks on existing links, buttons, inputs, menus, etc.
  */

  const INTERACTIVE_SELECTOR = [
    "a",
    "button",
    "input",
    "textarea",
    "select",
    "label",
    "summary",
    "[role='button']",
    "[role='link']",
    "[contenteditable='true']",
    ".dropdown",
    ".dropdown-menu"
  ].join(",");

  const CARD_SELECTOR = [
    ".song",
    ".song-card",
    ".map",
    ".map-card",
    ".beatmap",
    ".beatmap-card",
    ".card",
    "article",
    "[class*='song']",
    "[class*='map-card']",
    "[class*='beatmap']"
  ].join(",");

  function isInteractiveClick(target) {
    return Boolean(target.closest(INTERACTIVE_SELECTOR));
  }

  function findOneClickControl(card) {
    const candidates = Array.from(card.querySelectorAll("a, button"));

    return candidates.find((el) => {
      const href = (el.getAttribute("href") || "").toLowerCase();
      const title = (el.getAttribute("title") || "").toLowerCase();
      const aria = (el.getAttribute("aria-label") || "").toLowerCase();
      const text = (el.textContent || "").toLowerCase();
      const classes = (el.className || "").toString().toLowerCase();

      return (
        href.startsWith("beatsaver://") ||
        href.includes("oneclick") ||
        href.includes("one-click") ||
        title.includes("oneclick") ||
        title.includes("one-click") ||
        aria.includes("oneclick") ||
        aria.includes("one-click") ||
        text.includes("oneclick") ||
        text.includes("one-click") ||
        classes.includes("oneclick") ||
        classes.includes("one-click")
      );
    });
  }

  function findSongCard(target) {
    let el = target.closest(CARD_SELECTOR);

    while (el && el !== document.body) {
      if (findOneClickControl(el)) return el;
      el = el.parentElement?.closest?.(CARD_SELECTOR);
    }

    return null;
  }

  document.addEventListener(
    "click",
    (event) => {
      if (event.defaultPrevented) return;
      if (event.button !== 0) return;
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      if (isInteractiveClick(event.target)) return;

      const card = findSongCard(event.target);
      if (!card) return;

      const oneClick = findOneClickControl(card);
      if (!oneClick) return;

      event.preventDefault();
      event.stopPropagation();

      oneClick.click();
    },
    true
  );

  // Optional visual hint: cards with OneClick become clickable.
  const style = document.createElement("style");
  style.textContent = `
    .song, .song-card, .map-card, .beatmap-card, article, .card {
      cursor: pointer;
    }

    .song a, .song button,
    .song-card a, .song-card button,
    .map-card a, .map-card button,
    .beatmap-card a, .beatmap-card button,
    article a, article button,
    .card a, .card button {
      cursor: auto;
    }
  `;
  document.head.appendChild(style);
})();
