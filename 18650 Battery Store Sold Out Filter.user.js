// ==UserScript==
// @name         18650 Battery Store Sold Out Filter
// @namespace    https://github.com/royal32/tampermonkey-scripts
// @version      1.0.0
// @description  Adds a toggle that hides sold-out products from 18650 Battery Store listings.
// @author       Seth
// @homepageURL  https://github.com/royal32/tampermonkey-scripts
// @supportURL   https://github.com/royal32/tampermonkey-scripts/issues
// @updateURL    https://raw.githubusercontent.com/royal32/tampermonkey-scripts/main/18650%20Battery%20Store%20Sold%20Out%20Filter.user.js
// @downloadURL  https://raw.githubusercontent.com/royal32/tampermonkey-scripts/main/18650%20Battery%20Store%20Sold%20Out%20Filter.user.js
// @match        https://www.18650batterystore.com/*
// @match        https://18650batterystore.com/*
// @run-at       document-idle
// @grant        GM_addStyle
// ==/UserScript==

(function () {
  'use strict';

  const STORAGE_KEY = 'r32-hide-sold-out';
  const CONTROL_ID = 'r32-sold-out-filter';
  const HIDDEN_CLASS = 'r32-sold-out-hidden';
  const PRODUCT_SELECTOR = '.product-list--collection > .product-item';
  const INVENTORY_SELECTOR = '.product-item__inventory';
  const ACTION_SELECTOR = '.product-item__action-button';

  let hideSoldOut = readPreference();
  let updateQueued = false;

  GM_addStyle(`
    .${HIDDEN_CLASS} {
      display: none !important;
    }

    #${CONTROL_ID} {
      align-items: center;
      display: flex;
      justify-content: center;
      min-height: 44px;
      padding: 0 18px;
    }

    #${CONTROL_ID}.r32-sold-out-filter--standalone {
      border: 1px solid var(--border-color, #e1e3e4);
      border-radius: 3px;
      justify-content: flex-start;
      margin: 0 0 20px;
      width: fit-content;
    }

    #${CONTROL_ID} .r32-sold-out-filter__label {
      align-items: center;
      cursor: pointer;
      display: inline-flex;
      font-size: 14px;
      gap: 9px;
      line-height: 1.3;
      user-select: none;
      white-space: nowrap;
    }

    #${CONTROL_ID} .r32-sold-out-filter__checkbox {
      accent-color: currentColor;
      cursor: pointer;
      height: 16px;
      margin: 0;
      width: 16px;
    }

    #${CONTROL_ID} .r32-sold-out-filter__count {
      opacity: 0.7;
    }

    @media screen and (max-width: 640px) {
      #${CONTROL_ID} {
        border-top: 1px solid var(--border-color, #e1e3e4);
        flex-basis: 100%;
        order: 10;
        padding: 10px 12px;
      }

      #${CONTROL_ID}.r32-sold-out-filter--standalone {
        border: 1px solid var(--border-color, #e1e3e4);
      }
    }
  `);

  function readPreference() {
    try {
      return localStorage.getItem(STORAGE_KEY) === 'true';
    } catch (error) {
      console.warn(
        '[Sold Out Filter] Could not read saved preference.',
        error
      );
      return false;
    }
  }

  function savePreference() {
    try {
      localStorage.setItem(STORAGE_KEY, String(hideSoldOut));
    } catch (error) {
      console.warn(
        '[Sold Out Filter] Could not save preference.',
        error
      );
    }
  }

  function normalizeText(value) {
    return value.replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function isSoldOut(product) {
    const inventoryLabels =
      product.querySelectorAll(INVENTORY_SELECTOR);

    for (const label of inventoryLabels) {
      if (normalizeText(label.textContent || '') === 'sold out') {
        return true;
      }
    }

    const actionButtons =
      product.querySelectorAll(ACTION_SELECTOR);

    for (const button of actionButtons) {
      if (normalizeText(button.textContent || '') === 'sold out') {
        return true;
      }
    }

    return false;
  }

  function getProducts() {
    return Array.from(
      document.querySelectorAll(PRODUCT_SELECTOR)
    );
  }

  function createControl() {
    const wrapper = document.createElement('div');
    wrapper.id = CONTROL_ID;
    wrapper.className = 'collection__toolbar-item';

    wrapper.innerHTML = `
      <label class="r32-sold-out-filter__label">
        <input
          class="r32-sold-out-filter__checkbox"
          type="checkbox"
        >
        <span>Hide sold out</span>
        <span
          class="r32-sold-out-filter__count"
          aria-live="polite"
        ></span>
      </label>
    `;

    const checkbox = wrapper.querySelector(
      '.r32-sold-out-filter__checkbox'
    );

    checkbox.checked = hideSoldOut;

    checkbox.addEventListener('change', () => {
      hideSoldOut = checkbox.checked;
      savePreference();
      applyFilter();
    });

    return wrapper;
  }

  function ensureControl() {
    const products = getProducts();
    let control = document.getElementById(CONTROL_ID);

    if (products.length === 0) {
      control?.remove();
      return null;
    }

    if (control?.isConnected) {
      return control;
    }

    control = createControl();

    const toolbar = document.querySelector(
      '.collection__toolbar'
    );

    if (toolbar) {
      const sortControl = toolbar.querySelector(
        '.collection__toolbar-item--sort'
      );

      toolbar.insertBefore(
        control,
        sortControl || toolbar.lastElementChild
      );

      return control;
    }

    const productList = products[0].closest('.product-list');

    if (productList) {
      control.classList.add(
        'r32-sold-out-filter--standalone'
      );

      productList.before(control);
      return control;
    }

    return null;
  }

  function applyFilter() {
    const products = getProducts();
    let soldOutCount = 0;

    for (const product of products) {
      const soldOut = isSoldOut(product);
      soldOutCount += Number(soldOut);

      product.classList.toggle(
        HIDDEN_CLASS,
        hideSoldOut && soldOut
      );
    }

    const control = ensureControl();

    if (!control) {
      return;
    }

    const checkbox = control.querySelector(
      '.r32-sold-out-filter__checkbox'
    );

    const count = control.querySelector(
      '.r32-sold-out-filter__count'
    );

    checkbox.checked = hideSoldOut;
    checkbox.disabled = soldOutCount === 0;

    const countText = `(${soldOutCount})`;

    if (count.textContent !== countText) {
      count.textContent = countText;
    }

    control.hidden = products.length === 0;
  }

  function queueUpdate() {
    if (updateQueued) {
      return;
    }

    updateQueued = true;

    requestAnimationFrame(() => {
      updateQueued = false;
      applyFilter();
    });
  }

  const observer = new MutationObserver((mutations) => {
    const productListChanged = mutations.some(
      (mutation) =>
        mutation.addedNodes.length ||
        mutation.removedNodes.length
    );

    if (productListChanged) {
      queueUpdate();
    }
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
  });

  applyFilter();
})();
