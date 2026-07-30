// ==UserScript==
// @name         Amazon Unit Price Gradient + Sort + Title Verification
// @namespace    https://github.com/royal32/tampermonkey-scripts
// @version      1.6.0
// @description  Color-code Amazon unit prices, show normalized comparable values, sort cards by normalized unit price, and verify/correct unit prices from title size hints.
// @author       Seth
// @homepageURL  https://github.com/royal32/tampermonkey-scripts
// @supportURL   https://github.com/royal32/tampermonkey-scripts/issues
// @updateURL    https://raw.githubusercontent.com/royal32/tampermonkey-scripts/main/Amazon%20Unit%20Price%20Gradient%20%2B%20Sort%20%2B%20Title%20Verification.user.js
// @downloadURL  https://raw.githubusercontent.com/royal32/tampermonkey-scripts/main/Amazon%20Unit%20Price%20Gradient%20%2B%20Sort%20%2B%20Title%20Verification.user.js
// @match        https://www.amazon.com/*
// @match        https://smile.amazon.com/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(() => {
  'use strict';

  const RESULT_SELECTOR = '[data-component-type="s-search-result"]';
  const HIGHLIGHT_CLASS = 'tm-unit-price-gradient';
  const BADGE_CLASS = 'tm-unit-price-badge';
  const CONTROL_BAR_ID = 'tm-unit-price-sortbar';
  const CORRECTED_CLASS = 'tm-unit-price-corrected';

  const UNIT_PRICE_REGEX =
    /\$+\s*([\d,]+(?:\.\d+)?)\s*\/\s*(oz|ounce|ounces|fl\s*oz|fluid\s*ounce|fluid\s*ounces|lb|lbs|pound|pounds|count|ct|each|ea|unit|item|g|gram|grams|kg|kilogram|kilograms|ml|milliliter|milliliters|l|liter|liters)\b/i;

  let currentSortMode = 'none';
  let originalOrderCounter = 0;
  let verifyFromTitleEnabled = false;

  let isApplyingChanges = false;
  let pendingRefresh = false;
  let debounceTimer = null;

  const style = document.createElement('style');
  style.textContent = `
    .${HIGHLIGHT_CLASS} {
      padding: 1px 4px;
      border-radius: 6px;
      font-weight: 700;
      box-shadow: inset 0 0 0 1px rgba(0,0,0,.14);
      transition: background-color .15s ease, color .15s ease, outline-color .15s ease;
    }

    .${HIGHLIGHT_CLASS}.${CORRECTED_CLASS} {
      outline: 2px dashed rgba(0,0,0,.45);
      outline-offset: 2px;
    }

    .${BADGE_CLASS} {
      display: inline-block;
      margin-left: 6px;
      padding: 1px 6px;
      border-radius: 999px;
      font-size: 12px;
      line-height: 1.4;
      vertical-align: baseline;
      background: rgba(0,0,0,.06);
      color: inherit;
      box-shadow: inset 0 0 0 1px rgba(0,0,0,.10);
      white-space: nowrap;
    }

    #${CONTROL_BAR_ID} {
      position: sticky;
      top: 0;
      z-index: 9999;
      display: flex;
      gap: 8px;
      align-items: center;
      flex-wrap: wrap;
      margin: 8px 0 12px;
      padding: 10px 12px;
      border-radius: 10px;
      background: #fff;
      box-shadow: 0 1px 8px rgba(0,0,0,.10);
      border: 1px solid rgba(0,0,0,.08);
      font: 14px/1.4 Arial, sans-serif;
    }

    #${CONTROL_BAR_ID} .tm-label {
      font-weight: 700;
    }

    #${CONTROL_BAR_ID} button {
      border: 1px solid rgba(0,0,0,.18);
      background: #fff;
      border-radius: 8px;
      padding: 6px 10px;
      cursor: pointer;
      font: inherit;
    }

    #${CONTROL_BAR_ID} button:hover {
      background: #f7f7f7;
    }

    #${CONTROL_BAR_ID} button.tm-active {
      background: #eaf3ff;
      border-color: #7aa7e8;
    }

    #${CONTROL_BAR_ID} .tm-note {
      color: #555;
      font-size: 12px;
    }
  `;
  document.head.appendChild(style);

  function normalizeUnit(unitRaw) {
    const unit = unitRaw.toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim();
    const map = {
      'oz': 'oz',
      'ounce': 'oz',
      'ounces': 'oz',

      'floz': 'fl oz',
      'fl oz': 'fl oz',
      'fluid ounce': 'fl oz',
      'fluid ounces': 'fl oz',

      'lb': 'lb',
      'lbs': 'lb',
      'pound': 'lb',
      'pounds': 'lb',

      'count': 'count',
      'ct': 'count',
      'each': 'count',
      'ea': 'count',
      'unit': 'count',
      'item': 'count',

      'g': 'g',
      'gram': 'g',
      'grams': 'g',

      'kg': 'kg',
      'kilogram': 'kg',
      'kilograms': 'kg',

      'ml': 'ml',
      'milliliter': 'ml',
      'milliliters': 'ml',

      'l': 'l',
      'liter': 'l',
      'liters': 'l'
    };
    return map[unit] || unit;
  }

  function parseUnitPrice(text) {
    if (!text) return null;
    const match = text.match(UNIT_PRICE_REGEX);
    if (!match) return null;

    const value = Number(match[1].replace(/,/g, ''));
    if (!Number.isFinite(value)) return null;

    return {
      value,
      unit: normalizeUnit(match[2]),
      raw: match[0]
    };
  }

  function getComparableInfo(value, unit) {
    switch (unit) {
      case 'oz':
        return { family: 'mass', normalizedValue: value, baseUnit: 'oz' };
      case 'lb':
        return { family: 'mass', normalizedValue: value / 16, baseUnit: 'oz' };
      case 'g':
        return { family: 'mass', normalizedValue: value * 28.349523125, baseUnit: 'oz' };
      case 'kg':
        return { family: 'mass', normalizedValue: value * 453.59237, baseUnit: 'oz' };

      case 'fl oz':
        return { family: 'volume', normalizedValue: value, baseUnit: 'fl oz' };
      case 'ml':
        return { family: 'volume', normalizedValue: value * 29.5735295625, baseUnit: 'fl oz' };
      case 'l':
        return { family: 'volume', normalizedValue: value * (1000 / 29.5735295625), baseUnit: 'fl oz' };

      case 'count':
        return { family: 'count', normalizedValue: value, baseUnit: 'count' };

      default:
        return null;
    }
  }

  function toBaseQuantity(amount, unit) {
    switch (unit) {
      case 'oz': return { family: 'mass', quantity: amount, baseUnit: 'oz' };
      case 'lb': return { family: 'mass', quantity: amount * 16, baseUnit: 'oz' };
      case 'g': return { family: 'mass', quantity: amount / 28.349523125, baseUnit: 'oz' };
      case 'kg': return { family: 'mass', quantity: amount * 35.27396195, baseUnit: 'oz' };

      case 'fl oz': return { family: 'volume', quantity: amount, baseUnit: 'fl oz' };
      case 'ml': return { family: 'volume', quantity: amount / 29.5735295625, baseUnit: 'fl oz' };
      case 'l': return { family: 'volume', quantity: amount * 33.8140227, baseUnit: 'fl oz' };

      case 'count': return { family: 'count', quantity: amount, baseUnit: 'count' };

      default: return null;
    }
  }

  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    const s = window.getComputedStyle(el);
    return s.display !== 'none' && s.visibility !== 'hidden';
  }

  function getCandidateTextNodes(container) {
    return Array.from(container.querySelectorAll('span, div'))
      .filter(isVisible)
      .filter(el => {
        const text = (el.textContent || '').trim();
        if (!text || text.length > 80) return false;
        return UNIT_PRICE_REGEX.test(text);
      });
  }

  function scoreCandidate(el) {
    const text = (el.textContent || '').trim();
    const parsed = parseUnitPrice(text);
    if (!parsed) return null;

    let score = 0;
    score -= el.children.length * 10;
    score -= text.length;

    if (text === parsed.raw) score += 40;
    if (/^\(?\s*\$/.test(text)) score += 10;

    const cls = String(el.className || '');
    if (/price|basis|unit/i.test(cls)) score += 12;

    return { el, parsed, score };
  }

  function pickBestUnitPriceElement(resultCard) {
    const candidates = getCandidateTextNodes(resultCard)
      .map(scoreCandidate)
      .filter(Boolean);

    if (!candidates.length) return null;

    candidates.sort((a, b) => b.score - a.score);

    for (const candidate of candidates) {
      const betterDescendant = candidates.find(other =>
        other !== candidate &&
        candidate.el.contains(other.el) &&
        other.parsed.value === candidate.parsed.value &&
        other.parsed.unit === candidate.parsed.unit
      );
      if (!betterDescendant) return candidate;
    }

    return candidates[0];
  }

  function getCardTitle(card) {
    const selectors = [
      'h2 span',
      'h2 a span',
      '[data-cy="title-recipe"]',
      'a h2 span'
    ];
    for (const sel of selectors) {
      const el = card.querySelector(sel);
      const text = el?.textContent?.trim();
      if (text) return text;
    }
    return '';
  }

  function getCardPrice(card) {
    const offscreenPrices = Array.from(card.querySelectorAll('.a-price .a-offscreen'))
      .map(el => el.textContent?.trim())
      .filter(Boolean);

    for (const text of offscreenPrices) {
      const m = text.replace(/,/g, '').match(/\$([\d]+(?:\.\d+)?)/);
      if (m) {
        const value = Number(m[1]);
        if (Number.isFinite(value) && value > 0) return value;
      }
    }

    const text = card.textContent || '';
    const m = text.replace(/,/g, '').match(/\$([\d]+(?:\.\d{2})?)/);
    if (m) {
      const value = Number(m[1]);
      if (Number.isFinite(value) && value > 0) return value;
    }

    return null;
  }

  function cleanTitleForParsing(title) {
    return title
      .replace(/[|()[\],]/g, ' ')
      .replace(/\bplus\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function normalizeTitleUnit(rawUnit) {
    const u = rawUnit.toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim();

    if (['oz', 'ounce', 'ounces'].includes(u)) return 'oz';
    if (['fl oz', 'fluid ounce', 'fluid ounces'].includes(u)) return 'fl oz';
    if (['lb', 'lbs', 'pound', 'pounds'].includes(u)) return 'lb';
    if (['g', 'gram', 'grams'].includes(u)) return 'g';
    if (['kg', 'kilogram', 'kilograms'].includes(u)) return 'kg';
    if (['ml', 'milliliter', 'milliliters'].includes(u)) return 'ml';
    if (['l', 'liter', 'liters'].includes(u)) return 'l';

    if ([
      'count', 'ct',
      'serving', 'servings',
      'capsule', 'capsules',
      'tablet', 'tablets',
      'softgel', 'softgels',
      'pack', 'packs', 'pk',
      'piece', 'pieces', 'pcs'
    ].includes(u)) return 'count';

    return null;
  }

  function parseTitleSizeCandidates(title) {
    const cleaned = cleanTitleForParsing(title);
    const candidates = [];

    const unitPattern = '(fl\\s*oz|fluid\\s*ounces?|fluid\\s*ounce|oz|ounces?|lbs?|pounds?|lb|kg|kilograms?|g|grams?|ml|milliliters?|l|liters?|count|ct|servings?|capsules?|tablets?|softgels?|packs?|pk|pieces?|pcs?)';

    const multiRegex = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*[x×]\\s*(\\d+(?:\\.\\d+)?)\\s*${unitPattern}`, 'gi');
    let match;

    while ((match = multiRegex.exec(cleaned)) !== null) {
      const multiplier = Number(match[1]);
      const amount = Number(match[2]);
      const rawUnit = match[3];
      const normalized = normalizeTitleUnit(rawUnit);

      if (Number.isFinite(multiplier) && Number.isFinite(amount) && normalized) {
        candidates.push({
          amount: multiplier * amount,
          unit: normalized,
          source: match[0],
          confidence: normalized === 'count' ? 0.65 : 0.95
        });
      }
    }

    const singleRegex = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${unitPattern}`, 'gi');
    while ((match = singleRegex.exec(cleaned)) !== null) {
      const amount = Number(match[1]);
      const rawUnit = match[2];
      const normalized = normalizeTitleUnit(rawUnit);

      if (Number.isFinite(amount) && normalized) {
        let confidence = normalized === 'count' ? 0.55 : 0.85;

        const before = cleaned.slice(Math.max(0, match.index - 18), match.index).toLowerCase();
        const after = cleaned.slice(match.index, Math.min(cleaned.length, match.index + match[0].length + 24)).toLowerCase();

        if (/per\s*$/.test(before) || /\bper\b/.test(after)) confidence -= 0.35;
        if (/\bprotein\b|\bbcaa\b|\bglutamine\b|\bcaffeine\b|\bcalories\b|\bmg\b/.test(after)) confidence -= 0.30;
        if (/\bserving\b/.test(after) && normalized !== 'count') confidence -= 0.35;

        candidates.push({
          amount,
          unit: normalized,
          source: match[0],
          confidence
        });
      }
    }

    return candidates.filter(c => c.confidence > 0.15);
  }

  function chooseBestTitleQuantity(title, amazonUnitInfo) {
    const candidates = parseTitleSizeCandidates(title);
    if (!candidates.length || !amazonUnitInfo) return null;

    const compatible = candidates
      .map(c => {
        const base = toBaseQuantity(c.amount, c.unit);
        if (!base) return null;
        return { ...c, ...base };
      })
      .filter(Boolean)
      .filter(c => c.family === amazonUnitInfo.family);

    if (!compatible.length) return null;

    compatible.sort((a, b) => {
      if (b.confidence !== a.confidence) return b.confidence - a.confidence;
      return b.quantity - a.quantity;
    });

    return compatible[0];
  }

  function maybeCorrectUnitPriceFromTitle(card, amazonUnitPrice, amazonUnitInfo) {
    if (!verifyFromTitleEnabled) return null;
    if (!amazonUnitPrice || !amazonUnitInfo) return null;

    const title = getCardTitle(card);
    const price = getCardPrice(card);

    if (!title || !Number.isFinite(price) || price <= 0) return null;

    const inferred = chooseBestTitleQuantity(title, amazonUnitInfo);
    if (!inferred || !Number.isFinite(inferred.quantity) || inferred.quantity <= 0) return null;

    const correctedValue = price / inferred.quantity;
    if (!Number.isFinite(correctedValue) || correctedValue <= 0) return null;

    const correctedComparable = getComparableInfo(correctedValue, inferred.baseUnit || amazonUnitInfo.baseUnit);
    if (!correctedComparable) return null;

    const relativeDiff = Math.abs(correctedValue - amazonUnitPrice) / Math.max(amazonUnitPrice, correctedValue, 0.0001);
    if (relativeDiff < 0.12) return null;

    return {
      correctedUnitPrice: correctedValue,
      correctedComparableValue: correctedComparable.normalizedValue,
      correctedBaseUnit: correctedComparable.baseUnit,
      titleSource: inferred.source,
      titleQuantity: inferred.quantity,
      corrected: true
    };
  }

  function quantile(sortedValues, q) {
    if (!sortedValues.length) return NaN;
    if (sortedValues.length === 1) return sortedValues[0];

    const pos = (sortedValues.length - 1) * q;
    const base = Math.floor(pos);
    const rest = pos - base;

    if (sortedValues[base + 1] !== undefined) {
      return sortedValues[base] + rest * (sortedValues[base + 1] - sortedValues[base]);
    }
    return sortedValues[base];
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function valueToHue(value, low, high) {
    if (!(high > low)) return 120;
    const clipped = clamp(value, low, high);
    const ratio = (clipped - low) / (high - low);
    return 120 - ratio * 120;
  }

  function formatMoney(value) {
    if (!Number.isFinite(value)) return '$?';
    if (value >= 1) return `$${value.toFixed(2)}`;
    if (value >= 0.1) return `$${value.toFixed(3)}`;
    if (value >= 0.01) return `$${value.toFixed(4)}`;
    return `$${value.toPrecision(2)}`;
  }

  function clearExistingEnhancements() {
    document.querySelectorAll(`.${HIGHLIGHT_CLASS}`).forEach(el => {
      el.classList.remove(HIGHLIGHT_CLASS, CORRECTED_CLASS);
      el.style.backgroundColor = '';
      el.style.color = '';
      el.removeAttribute('title');
    });

    document.querySelectorAll(`.${BADGE_CLASS}`).forEach(el => el.remove());
  }

  function ensureOriginalOrderIndex(card) {
    if (!card.dataset.tmOriginalOrder) {
      originalOrderCounter += 1;
      card.dataset.tmOriginalOrder = String(originalOrderCounter);
    }
  }

  function collectItems() {
    const resultCards = Array.from(document.querySelectorAll(RESULT_SELECTOR));
    const items = [];

    for (const card of resultCards) {
      ensureOriginalOrderIndex(card);

      const best = pickBestUnitPriceElement(card);
      if (!best) continue;

      const amazonComp = getComparableInfo(best.parsed.value, best.parsed.unit);
      if (!amazonComp) continue;

      const correction = maybeCorrectUnitPriceFromTitle(card, best.parsed.value, amazonComp);

      const effectiveUnitPrice = correction ? correction.correctedUnitPrice : best.parsed.value;
      const effectiveComparableValue = correction ? correction.correctedComparableValue : amazonComp.normalizedValue;
      const effectiveBaseUnit = correction ? correction.correctedBaseUnit : amazonComp.baseUnit;

      items.push({
        card,
        el: best.el,
        title: getCardTitle(card),
        originalValue: best.parsed.value,
        originalUnit: best.parsed.unit,
        family: amazonComp.family,
        normalizedValue: effectiveComparableValue,
        baseUnit: effectiveBaseUnit,
        displayUnitPrice: effectiveUnitPrice,
        originalOrder: Number(card.dataset.tmOriginalOrder || 0),
        correctedFromTitle: !!correction,
        titleSource: correction?.titleSource || null
      });
    }

    const seen = new Set();
    return items.filter(item => {
      if (seen.has(item.el)) return false;
      seen.add(item.el);
      return true;
    });
  }

  function addBadge(item) {
    if (!item.el || !item.el.parentNode) return;

    const existingNext = item.el.nextElementSibling;
    let desiredText = '';

    if (item.correctedFromTitle) {
      desiredText = `≈ ${formatMoney(item.displayUnitPrice)}/${item.baseUnit} title`;
    } else if (item.originalUnit !== item.baseUnit) {
      desiredText = `≈ ${formatMoney(item.normalizedValue)}/${item.baseUnit}`;
    } else {
      if (existingNext?.classList?.contains(BADGE_CLASS)) existingNext.remove();
      return;
    }

    if (existingNext?.classList?.contains(BADGE_CLASS)) {
      if (existingNext.textContent !== desiredText) {
        existingNext.textContent = desiredText;
      }
      return;
    }

    const badge = document.createElement('span');
    badge.className = BADGE_CLASS;
    badge.textContent = desiredText;
    item.el.insertAdjacentElement('afterend', badge);
  }

  function applyGradient(items) {
    clearExistingEnhancements();

    const groups = new Map();
    for (const item of items) {
      if (!groups.has(item.family)) groups.set(item.family, []);
      groups.get(item.family).push(item);
    }

    for (const [, group] of groups) {
      const values = group
        .map(x => x.normalizedValue)
        .filter(Number.isFinite)
        .sort((a, b) => a - b);

      if (!values.length) continue;

      const uniqueValues = new Set(values.map(v => v.toFixed(6)));
      const hasVariation = uniqueValues.size > 1;

      let low = quantile(values, 0.10);
      let high = quantile(values, 0.90);

      if (!(high > low)) {
        low = values[0];
        high = values[values.length - 1];
      }

      const sortedGroup = [...group].sort((a, b) => a.normalizedValue - b.normalizedValue);

      for (const item of group) {
        const hue = hasVariation ? valueToHue(item.normalizedValue, low, high) : 120;

        item.el.classList.add(HIGHLIGHT_CLASS);
        if (item.correctedFromTitle) item.el.classList.add(CORRECTED_CLASS);

        item.el.style.backgroundColor = `hsl(${hue}, 85%, 82%)`;
        item.el.style.color = `hsl(${hue}, 70%, 22%)`;

        const rank = sortedGroup.findIndex(x => x === item) + 1;

        let title =
          `Amazon: ${formatMoney(item.originalValue)}/${item.originalUnit}\n` +
          `Comparable: ${formatMoney(item.normalizedValue)}/${item.baseUnit}\n` +
          `Rank: ${rank} of ${sortedGroup.length}`;

        if (item.correctedFromTitle) {
          title += `\nCorrected from title units: ${item.titleSource}`;
        }

        item.el.title = title;
        addBadge(item);
      }
    }
  }

  function getSortContainer(cards) {
    if (!cards.length) return null;

    const parentCounts = new Map();
    for (const card of cards) {
      const parent = card.parentElement;
      if (!parent) continue;
      parentCounts.set(parent, (parentCounts.get(parent) || 0) + 1);
    }

    let bestParent = null;
    let bestCount = 0;
    for (const [parent, count] of parentCounts.entries()) {
      if (count > bestCount) {
        bestCount = count;
        bestParent = parent;
      }
    }

    return bestParent;
  }

  function sortCards(mode, items) {
    const cards = Array.from(document.querySelectorAll(RESULT_SELECTOR));
    if (!cards.length) return;

    for (const card of cards) ensureOriginalOrderIndex(card);

    const container = getSortContainer(cards);
    if (!container) return;

    const itemMap = new Map(items.map(item => [item.card, item]));
    const children = Array.from(container.children);

    const cardSlots = [];
    const directCards = [];

    children.forEach((node, index) => {
      if (node.matches?.(RESULT_SELECTOR)) {
        cardSlots.push(index);
        directCards.push(node);
      }
    });

    if (!directCards.length) return;

    const sortedCards = [...directCards].sort((a, b) => {
      const aItem = itemMap.get(a);
      const bItem = itemMap.get(b);

      if (mode === 'none') {
        return Number(a.dataset.tmOriginalOrder) - Number(b.dataset.tmOriginalOrder);
      }

      const aHas = !!aItem;
      const bHas = !!bItem;

      if (aHas && bHas) {
        const diff = aItem.normalizedValue - bItem.normalizedValue;
        if (diff !== 0) {
          return mode === 'asc' ? diff : -diff;
        }
        return aItem.originalOrder - bItem.originalOrder;
      }

      if (aHas && !bHas) return -1;
      if (!aHas && bHas) return 1;

      return Number(a.dataset.tmOriginalOrder) - Number(b.dataset.tmOriginalOrder);
    });

    const alreadyInOrder = directCards.every((card, i) => card === sortedCards[i]);
    if (alreadyInOrder) return;

    for (let i = 0; i < cardSlots.length; i++) {
      const slotIndex = cardSlots[i];
      const referenceNode = container.children[slotIndex];
      const card = sortedCards[i];

      if (referenceNode !== card) {
        container.insertBefore(card, referenceNode);
      }
    }
  }

  function updateControlBarState() {
    const bar = document.getElementById(CONTROL_BAR_ID);
    if (!bar) return;

    bar.querySelectorAll('button[data-mode]').forEach(btn => {
      btn.classList.toggle('tm-active', btn.dataset.mode === currentSortMode);
    });

    const verifyBtn = bar.querySelector('button[data-action="verify"]');
    if (verifyBtn) {
      verifyBtn.classList.toggle('tm-active', verifyFromTitleEnabled);
      verifyBtn.textContent = verifyFromTitleEnabled ? 'Verify title units: On' : 'Verify title units: Off';
    }
  }

  function ensureControlBar(items) {
    let bar = document.getElementById(CONTROL_BAR_ID);

    const cards = Array.from(document.querySelectorAll(RESULT_SELECTOR));
    const container = getSortContainer(cards);
    if (!container) return;

    if (!bar) {
      bar = document.createElement('div');
      bar.id = CONTROL_BAR_ID;
      bar.innerHTML = `
        <span class="tm-label">Unit-price sort:</span>
        <button type="button" data-mode="asc">Low → High</button>
        <button type="button" data-mode="desc">High → Low</button>
        <button type="button" data-mode="none">Original</button>
        <button type="button" data-action="verify">Verify title units: Off</button>
        <span class="tm-note"></span>
      `;

      bar.addEventListener('click', (event) => {
        const modeBtn = event.target.closest('button[data-mode]');
        if (modeBtn) {
          currentSortMode = modeBtn.dataset.mode;
          refreshAll();
          return;
        }

        const verifyBtn = event.target.closest('button[data-action="verify"]');
        if (verifyBtn) {
          verifyFromTitleEnabled = !verifyFromTitleEnabled;
          refreshAll();
        }
      });
    }

    if (!bar.isConnected) {
      container.parentElement?.insertBefore(bar, container);
    }

    const correctedCount = items.filter(x => x.correctedFromTitle).length;
    const comparableCount = items.length;
    const note = bar.querySelector('.tm-note');

    if (note) {
      note.textContent = verifyFromTitleEnabled
        ? `${comparableCount} comparable listings • ${correctedCount} corrected from title`
        : `${comparableCount} comparable listings found on page`;
    }

    updateControlBarState();
  }

  function refreshAll() {
    if (isApplyingChanges) {
      pendingRefresh = true;
      return;
    }

    isApplyingChanges = true;
    try {
      const items = collectItems();
      applyGradient(items);
      ensureControlBar(items);
      sortCards(currentSortMode, items);
      updateControlBarState();
    } finally {
      isApplyingChanges = false;
    }

    if (pendingRefresh) {
      pendingRefresh = false;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(refreshAll, 50);
    }
  }

  function scheduleApply() {
    if (isApplyingChanges) {
      pendingRefresh = true;
      return;
    }
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(refreshAll, 250);
  }

  refreshAll();

  const observer = new MutationObserver((mutations) => {
    if (isApplyingChanges) return;

    const relevant = mutations.some(m => {
      if (m.type === 'characterData') return true;

      if (m.type === 'childList') {
        const nodes = [...m.addedNodes, ...m.removedNodes];
        return nodes.some(node => {
          if (!(node instanceof Element)) return true;
          if (node.id === CONTROL_BAR_ID) return false;
          if (node.classList?.contains(BADGE_CLASS)) return false;
          return true;
        });
      }

      return false;
    });

    if (relevant) scheduleApply();
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true
  });

  window.addEventListener('scroll', scheduleApply, { passive: true });
})();
