// ==UserScript==
// @name         Tailscale: Organize tagged devices
// @namespace    https://github.com/royal32/tampermonkey-scripts
// @version      1.2.0
// @description  Separates and compacts tagged devices, moves Expiry Disabled beside each name, and always shows the status dot beside the name.
// @author       Seth
// @homepageURL  https://github.com/royal32/tampermonkey-scripts
// @supportURL   https://github.com/royal32/tampermonkey-scripts/issues
// @updateURL    https://raw.githubusercontent.com/royal32/tampermonkey-scripts/main/Tailscale%3A%20Organize%20tagged%20devices.user.js
// @downloadURL  https://raw.githubusercontent.com/royal32/tampermonkey-scripts/main/Tailscale%3A%20Organize%20tagged%20devices.user.js
// @match        https://console.tailscale.com/admin/*
// @match        https://login.tailscale.com/admin/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(() => {
  'use strict';

  const MACHINE_LINK = 'a[href*="/admin/machines/"]';
  const STYLE_ID = 'tm-tagged-devices-style';
  const EXPIRY_TEXT = 'expiry disabled';

  const ATTR = {
    separator: 'data-tm-tagged-devices-separator',
    aboveTable: 'data-tm-tagged-devices-above-table',
    beforeTagged: 'data-tm-before-tagged-devices',
    firstTagged: 'data-tm-first-tagged-device',
    compact: 'data-tm-compact-tagged-device',
    statusDot: 'data-tm-device-name-status-dot',
    expirySource: 'data-tm-expiry-disabled-source',
    expiryMoved: 'data-tm-expiry-disabled-moved',
    expiryLink: 'data-tm-device-name-with-expiry',
    legacyCaption: 'data-tm-tagged-devices-caption',
  };

  const OBSERVER_OPTIONS = {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: [
      'class',
      'style',
      'hidden',
      'aria-hidden',
    ],
  };

  let scheduled = false;
  let observer;

  function installStyles() {
    if (document.getElementById(STYLE_ID)) {
      return;
    }

    const style = document.createElement('style');
    style.id = STYLE_ID;

    style.textContent = `
      tr[${ATTR.separator}],
      tr[${ATTR.separator}] > td,
      tr[${ATTR.separator}] .tm-tagged-devices-heading {
        background: transparent !important;
        border: 0 !important;
        box-shadow: none !important;
      }

      tr[${ATTR.beforeTagged}] {
        border-bottom: 0 !important;
      }

      tr[${ATTR.firstTagged}] {
        border-top:
          var(--tm-tagged-border-width, 1px)
          var(--tm-tagged-border-style, solid)
          var(
            --tm-tagged-border-color,
            rgba(127, 127, 127, 0.3)
          )
          !important;
      }

      tr[${ATTR.compact}] {
        height: auto !important;
        min-height: 0 !important;
      }

      tr[${ATTR.compact}] > td {
        padding-top: 0.4rem !important;
        padding-bottom: 0.4rem !important;
      }

      tr[${ATTR.compact}] p {
        margin-block: 0 !important;
      }

      tr[${ATTR.separator}] > td {
        box-sizing: border-box;
        padding: 1.5rem 0.5rem 0.65rem !important;
      }

      .tm-tagged-devices-heading {
        color: inherit;
        display: block;
        font-size: 1.125rem;
        font-weight: 650;
        line-height: 1.5rem;
        opacity: 0.68;
        white-space: nowrap;
      }

      [${ATTR.aboveTable}] {
        background: transparent !important;
        border: 0 !important;
        box-shadow: none !important;
        box-sizing: border-box;
        display: block;
        padding: 0.75rem 0.5rem 0.65rem;
        width: 100%;
      }

      /*
       * Tailscale already renders this status dot for narrow
       * layouts. Keep the original dot visible at all widths.
       */
      [${ATTR.statusDot}] {
        display: inline-block !important;
        flex: none !important;
      }

      [${ATTR.expirySource}] {
        display: none !important;
      }

      a[${ATTR.expiryLink}] {
        align-items: center !important;
        display: inline-flex !important;
        flex-flow: row nowrap !important;
        gap: 0.4rem !important;
        max-width: 100% !important;
        vertical-align: middle !important;
      }

      [${ATTR.expiryMoved}] {
        align-items: center !important;
        display: inline-flex !important;
        flex: none !important;
        line-height: 1 !important;
        margin: 0 !important;
        pointer-events: none !important;
        vertical-align: middle !important;
        white-space: nowrap !important;
        zoom: 0.8;
      }

      [${ATTR.expiryMoved}] > * {
        align-items: center !important;
        display: inline-flex !important;
        margin: 0 !important;
      }

      @supports not (zoom: 1) {
        [${ATTR.expiryMoved}] {
          transform: scale(0.8);
          transform-origin: left center;
        }
      }
    `;

    (document.head || document.documentElement)
      .appendChild(style);
  }

  function normalizeText(element) {
    return (element?.textContent || '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function setMarker(element, attribute, enabled) {
    if (
      !element ||
      element.hasAttribute(attribute) === enabled
    ) {
      return;
    }

    element.toggleAttribute(attribute, enabled);
  }

  function isDeviceRow(node) {
    return (
      node instanceof HTMLTableRowElement &&
      Boolean(node.querySelector(MACHINE_LINK))
    );
  }

  function isRelevantRow(node) {
    return (
      isDeviceRow(node) ||
      (
        node instanceof HTMLTableRowElement &&
        node.hasAttribute(ATTR.separator)
      )
    );
  }

  function isTaggedDeviceRow(row) {
    return Array.from(
      row.querySelectorAll('span, div')
    ).some((element) => {
      return /^tag:\s*(?:\S.*)?$/i.test(
        normalizeText(element)
      );
    });
  }

  function isVisible(row) {
    if (
      !row.isConnected ||
      row.hidden ||
      row.getAttribute('aria-hidden') === 'true' ||
      !row.getClientRects().length
    ) {
      return false;
    }

    return (
      getComputedStyle(row).visibility !== 'hidden'
    );
  }

  function createHeading() {
    const heading = document.createElement('div');

    heading.className =
      'tm-tagged-devices-heading';

    heading.setAttribute('role', 'heading');
    heading.setAttribute('aria-level', '2');
    heading.textContent = 'Tagged Devices';

    return heading;
  }

  function createSeparatorRow() {
    const row = document.createElement('tr');
    row.setAttribute(ATTR.separator, '');

    const cell = document.createElement('td');
    cell.colSpan = 100;
    cell.appendChild(createHeading());

    row.appendChild(cell);

    return row;
  }

  function getAboveTableHeading(table) {
    const heading = table.previousElementSibling;

    return heading?.hasAttribute(ATTR.aboveTable)
      ? heading
      : null;
  }

  function setAboveTableHeading(table, enabled) {
    const existing = getAboveTableHeading(table);

    if (!enabled) {
      existing?.remove();
      return;
    }

    if (existing) {
      return;
    }

    const heading = createHeading();
    heading.setAttribute(ATTR.aboveTable, '');

    table.before(heading);
  }

  function stripDuplicateIds(element) {
    element.removeAttribute('id');

    element
      .querySelectorAll('[id]')
      .forEach((child) => {
        child.removeAttribute('id');
      });
  }

  function updateNameStatusDot(
    row,
    machineLink
  ) {
    const nameLine = machineLink?.parentElement;

    /*
     * The native mobile dot is the direct rounded 2×2 span
     * immediately beside the machine link.
     */
    const statusDot =
      nameLine?.querySelector(
        ':scope > span.w-2.h-2.rounded-full'
      ) || null;

    row
      .querySelectorAll(`[${ATTR.statusDot}]`)
      .forEach((marked) => {
        setMarker(
          marked,
          ATTR.statusDot,
          marked === statusDot
        );
      });

    setMarker(
      statusDot,
      ATTR.statusDot,
      true
    );
  }

  function findExpirySource(row) {
    const marked = row.querySelector(
      `[${ATTR.expirySource}]`
    );

    if (
      marked &&
      normalizeText(marked).toLowerCase() ===
        EXPIRY_TEXT
    ) {
      return marked;
    }

    marked?.removeAttribute(ATTR.expirySource);

    const candidates = Array.from(
      row.querySelectorAll('*')
    )
      .filter((element) => {
        return (
          !element.closest(
            `[${ATTR.expiryMoved}]`
          ) &&
          normalizeText(element).toLowerCase() ===
            EXPIRY_TEXT
        );
      })
      .sort((first, second) => {
        return (
          first.childElementCount -
          second.childElementCount
        );
      });

    if (!candidates.length) {
      return null;
    }

    let source = candidates[0];

    while (
      source.parentElement &&
      source.parentElement !== row &&
      !source.parentElement.matches(MACHINE_LINK) &&
      normalizeText(
        source.parentElement
      ).toLowerCase() === EXPIRY_TEXT
    ) {
      source = source.parentElement;
    }

    return source;
  }

  function clearMovedExpiry(row) {
    row
      .querySelectorAll(
        `[${ATTR.expiryMoved}]`
      )
      .forEach((element) => {
        element.remove();
      });

    row
      .querySelectorAll(
        `[${ATTR.expiryLink}]`
      )
      .forEach((link) => {
        link.removeAttribute(ATTR.expiryLink);
      });
  }

  function updateExpiryPlacement(
    row,
    machineLink
  ) {
    if (!(machineLink instanceof HTMLElement)) {
      clearMovedExpiry(row);
      return;
    }

    const source = findExpirySource(row);

    if (!source) {
      clearMovedExpiry(row);
      return;
    }

    setMarker(
      source,
      ATTR.expirySource,
      true
    );

    row
      .querySelectorAll(
        `[${ATTR.expiryMoved}]`
      )
      .forEach((moved) => {
        if (moved.parentElement !== machineLink) {
          moved.remove();
        }
      });

    let moved = machineLink.querySelector(
      `:scope > [${ATTR.expiryMoved}]`
    );

    if (!moved) {
      moved = document.createElement('span');

      moved.setAttribute(
        ATTR.expiryMoved,
        ''
      );

      moved.setAttribute(
        'aria-label',
        normalizeText(source) ||
          'Expiry Disabled'
      );

      const visual = source.cloneNode(true);

      visual.removeAttribute(
        ATTR.expirySource
      );

      visual.removeAttribute(
        ATTR.expiryMoved
      );

      visual.setAttribute(
        'aria-hidden',
        'true'
      );

      stripDuplicateIds(visual);

      moved.appendChild(visual);
      machineLink.appendChild(moved);
    }

    setMarker(
      machineLink,
      ATTR.expiryLink,
      true
    );
  }

  function updateDeviceName(row) {
    const machineLink =
      row.querySelector(MACHINE_LINK);

    updateNameStatusDot(
      row,
      machineLink
    );

    updateExpiryPlacement(
      row,
      machineLink
    );
  }

  function setFirstTaggedBorder(
    tbody,
    row
  ) {
    tbody
      .querySelectorAll(
        `tr[${ATTR.firstTagged}]`
      )
      .forEach((marked) => {
        if (marked === row) {
          return;
        }

        marked.removeAttribute(
          ATTR.firstTagged
        );

        marked.style.removeProperty(
          '--tm-tagged-border-width'
        );

        marked.style.removeProperty(
          '--tm-tagged-border-style'
        );

        marked.style.removeProperty(
          '--tm-tagged-border-color'
        );
      });

    if (!row) {
      return;
    }

    const style = getComputedStyle(row);

    const width =
      parseFloat(style.borderBottomWidth) > 0
        ? style.borderBottomWidth
        : '1px';

    const borderStyle =
      style.borderBottomStyle !== 'none'
        ? style.borderBottomStyle
        : 'solid';

    const color =
      style.borderBottomColor ||
      'rgba(127, 127, 127, 0.3)';

    setMarker(
      row,
      ATTR.firstTagged,
      true
    );

    const properties = {
      '--tm-tagged-border-width': width,
      '--tm-tagged-border-style':
        borderStyle,
      '--tm-tagged-border-color': color,
    };

    for (
      const [property, value] of
      Object.entries(properties)
    ) {
      if (
        row.style.getPropertyValue(property) !== value
      ) {
        row.style.setProperty(
          property,
          value
        );
      }
    }
  }

  function sameOrder(actual, desired) {
    return (
      actual.length === desired.length &&
      actual.every(
        (node, index) =>
          node === desired[index]
      )
    );
  }

  function organizeTbody(tbody) {
    const table = tbody.closest('table');

    if (!(table instanceof HTMLTableElement)) {
      return;
    }

    table
      .querySelector(
        `:scope > caption[${ATTR.legacyCaption}]`
      )
      ?.remove();

    const children =
      Array.from(tbody.children);

    const deviceRows =
      children.filter(isDeviceRow);

    let separator = children.find((node) => {
      return (
        node instanceof HTMLTableRowElement &&
        node.hasAttribute(ATTR.separator)
      );
    });

    if (!deviceRows.length) {
      separator?.remove();
      setAboveTableHeading(table, false);
      setFirstTaggedBorder(tbody, null);
      return;
    }

    const regularRows = [];
    const taggedRows = [];

    for (const row of deviceRows) {
      updateDeviceName(row);

      const tagged =
        isTaggedDeviceRow(row);

      setMarker(
        row,
        ATTR.compact,
        tagged
      );

      (
        tagged
          ? taggedRows
          : regularRows
      ).push(row);
    }

    const visibleRegular =
      regularRows.filter(isVisible);

    const visibleTagged =
      taggedRows.filter(isVisible);

    const showHeading =
      visibleTagged.length > 0;

    const headingAboveTable =
      showHeading &&
      visibleRegular.length === 0;

    const lastVisibleRegular =
      showHeading && !headingAboveTable
        ? visibleRegular.at(-1)
        : null;

    tbody
      .querySelectorAll(
        `tr[${ATTR.beforeTagged}]`
      )
      .forEach((row) => {
        setMarker(
          row,
          ATTR.beforeTagged,
          row === lastVisibleRegular
        );
      });

    setMarker(
      lastVisibleRegular,
      ATTR.beforeTagged,
      true
    );

    if (
      !showHeading ||
      headingAboveTable
    ) {
      separator?.remove();
      separator = null;
    } else if (!separator) {
      separator = createSeparatorRow();
    }

    setFirstTaggedBorder(
      tbody,
      showHeading && !headingAboveTable
        ? visibleTagged[0]
        : null
    );

    setAboveTableHeading(
      table,
      headingAboveTable
    );

    const desired = [
      ...regularRows,
      ...(separator ? [separator] : []),
      ...taggedRows,
    ];

    const current =
      Array.from(tbody.children)
        .filter(isRelevantRow);

    if (sameOrder(current, desired)) {
      return;
    }

    const latest =
      Array.from(tbody.children);

    let lastRelevantIndex = -1;

    for (
      let index = 0;
      index < latest.length;
      index += 1
    ) {
      if (isRelevantRow(latest[index])) {
        lastRelevantIndex = index;
      }
    }

    const anchor =
      latest
        .slice(lastRelevantIndex + 1)
        .find((node) => {
          return !isRelevantRow(node);
        }) || null;

    const fragment =
      document.createDocumentFragment();

    desired.forEach((node) => {
      fragment.appendChild(node);
    });

    tbody.insertBefore(fragment, anchor);
  }

  function collectTbodies() {
    const tbodies = new Set();

    const selector = [
      MACHINE_LINK,
      `tr[${ATTR.separator}]`,
      `[${ATTR.aboveTable}]`,
      `caption[${ATTR.legacyCaption}]`,
    ].join(',');

    document
      .querySelectorAll(selector)
      .forEach((element) => {
        if (element.matches(MACHINE_LINK)) {
          const tbody =
            element.closest('tbody');

          if (tbody) {
            tbodies.add(tbody);
          }

          return;
        }

        if (
          element.matches(
            `tr[${ATTR.separator}]`
          )
        ) {
          const tbody =
            element.closest('tbody');

          if (tbody) {
            tbodies.add(tbody);
          }

          return;
        }

        if (
          element.matches(
            `[${ATTR.aboveTable}]`
          )
        ) {
          const table =
            element.nextElementSibling;

          if (
            table instanceof HTMLTableElement &&
            table.tBodies[0]
          ) {
            tbodies.add(table.tBodies[0]);
          } else {
            element.remove();
          }

          return;
        }

        const table =
          element.closest('table');

        if (table?.tBodies[0]) {
          tbodies.add(table.tBodies[0]);
        }

        element.remove();
      });

    return tbodies;
  }

  function observe() {
    observer.observe(
      document.documentElement,
      OBSERVER_OPTIONS
    );
  }

  function apply() {
    scheduled = false;
    observer.disconnect();

    try {
      installStyles();

      collectTbodies()
        .forEach(organizeTbody);
    } finally {
      observer.takeRecords();
      observe();
    }
  }

  function schedule() {
    if (scheduled) {
      return;
    }

    scheduled = true;
    requestAnimationFrame(apply);
  }

  function subtreeTouchesMachines(node) {
    if (!(node instanceof Element)) {
      return false;
    }

    return Boolean(
      node.matches(MACHINE_LINK) ||
      node.querySelector(MACHINE_LINK) ||
      node.matches(
        `[${ATTR.aboveTable}], ` +
        `caption[${ATTR.legacyCaption}]`
      ) ||
      node.querySelector(
        `[${ATTR.aboveTable}], ` +
        `caption[${ATTR.legacyCaption}]`
      )
    );
  }

  observer = new MutationObserver(
    (mutations) => {
      const relevant = mutations.some(
        (mutation) => {
          const target = mutation.target;

          if (mutation.type === 'attributes') {
            return (
              target instanceof Element &&
              Boolean(
                target.closest('table') ||
                target.matches(
                  `[${ATTR.aboveTable}]`
                ) ||
                target.querySelector(
                  MACHINE_LINK
                )
              )
            );
          }

          if (
            target instanceof Element &&
            target.closest('table')
          ) {
            return true;
          }

          return (
            Array.from(
              mutation.addedNodes
            ).some(subtreeTouchesMachines) ||
            Array.from(
              mutation.removedNodes
            ).some(subtreeTouchesMachines)
          );
        }
      );

      if (relevant) {
        schedule();
      }
    }
  );

  observe();

  window.addEventListener(
    'resize',
    schedule,
    { passive: true }
  );

  window.addEventListener(
    'popstate',
    schedule
  );

  schedule();
})();
