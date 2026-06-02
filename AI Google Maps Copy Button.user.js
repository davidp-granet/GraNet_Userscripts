// ==UserScript==
// @name        Google Maps Copy CSV/TSV Buttons
// @namespace   Violentmonkey Scripts
// @icon        https://www.google.com/images/branding/product/ico/web_maps_icon_32dp.ico
// @version     1.1.0
// @description Adds Copy CSV and Copy TSV buttons to Google Maps business/place listings.
// @author      Dave P
//
// @match       https://www.google.com/maps*
// @match       https://www.google.com/*/maps*
// @match       https://maps.google.com/*
//
// @grant       GM_setClipboard
// @grant       GM_addStyle
// ==/UserScript==

(function () {
  'use strict';

  const BUTTON_CONTAINER_ID = 'gm-copy-row-buttons';
  const CSV_BUTTON_ID = 'gm-copy-csv-button';
  const TSV_BUTTON_ID = 'gm-copy-tsv-button';

  /*
   * Column order:
   *
   * Company Name, Email, Phone, Website, Address, Google Maps URL
   *
   * Google Maps usually does not expose an email address, so Email is blank.
   */

  function clean(value) {
    return (value ?? '').trim();
  }

  /*
   * Proper CSV escaping.
   *
   * CSV uses commas as separators, so fields containing commas, quotes,
   * or line breaks need to be quoted.
   *
   * Example:
   *   Bob's "Pizza", LLC
   *
   * Becomes:
   *   "Bob's ""Pizza"", LLC"
   */
  function escapeCSV(value) {
    const text = clean(value);

    if (/[",\n\r]/.test(text)) {
      return `"${text.replaceAll('"', '""')}"`;
    }

    return text;
  }

  /*
   * Spreadsheet-friendly TSV escaping.
   *
   * TSV is better for direct paste into Excel/Google Sheets because tabs
   * naturally split columns from clipboard text.
   *
   * Tabs and line breaks inside values are replaced with spaces so they do
   * not break the pasted row.
   */
  function escapeTSV(value) {
    return clean(value)
      .replaceAll('\t', ' ')
      .replaceAll('\r', ' ')
      .replaceAll('\n', ' ');
  }

  function toCSVRow(record) {
    return [
      record.companyName,
      record.email,
      record.phone,
      record.website,
      record.address,
      record.googleMapsUrl
    ].map(escapeCSV).join(',') + '\n';
  }

  function toTSVRow(record) {
    return [
      record.companyName,
      record.email,
      record.phone,
      record.website,
      record.address,
      record.googleMapsUrl
    ].map(escapeTSV).join('\t') + '\n';
  }

  /*
   * Google Maps place/business panels usually live inside [role="main"].
   * Keeping reads scoped to this panel reduces accidental matches elsewhere.
   */
  function getPlacePanel() {
    return document.querySelector('[role="main"]');
  }

  function getHeading(panel) {
    return panel?.querySelector('h1');
  }

  function readAria(panel, selector, prefixToRemove = '') {
    const value = clean(panel?.querySelector(selector)?.getAttribute('aria-label'));

    if (!value || !prefixToRemove) return value;

    return clean(value.replace(new RegExp(`^${prefixToRemove}:\\s*`, 'i'), ''));
  }

  function readCompanyName() {
    const panel = getPlacePanel();
    return clean(getHeading(panel)?.textContent);
  }

  function readAddress() {
    const panel = getPlacePanel();
    return readAria(panel, '[data-item-id="address"]', 'Address');
  }

  function readPhoneNumber() {
    const panel = getPlacePanel();
    return readAria(panel, '[data-item-id^="phone"]', 'Phone');
  }

  function readWebsite() {
    const panel = getPlacePanel();

    /*
     * This selector depends on Google's current DOM.
     * If website copying breaks later, this is one of the first selectors to check.
     */
    return clean(panel?.querySelector('a[data-tooltip="Open website"]')?.href);
  }

  function readCurrentMapsUrl() {
    /*
     * This avoids opening the Share modal, which is slower and more fragile.
     * It copies the current Maps URL instead of Google's shortened share URL.
     */
    return clean(location.href.split('&')[0]);
  }

  async function getPlaceRecord() {
    return {
      companyName: readCompanyName(),
      email: '',
      phone: readPhoneNumber(),
      website: readWebsite(),
      address: readAddress(),
      googleMapsUrl: readCurrentMapsUrl()
    };
  }

  async function copyRow(button, format) {
    const originalText = button.textContent;

    try {
      button.disabled = true;
      button.textContent = 'Copying...';

      const record = await getPlaceRecord();
      const row = format === 'csv'
        ? toCSVRow(record)
        : toTSVRow(record);

      GM_setClipboard(row, 'text');

      button.textContent = 'Copied';
    } catch (error) {
      console.error('[Google Maps Copy Buttons]', error);
      button.textContent = 'Failed';
    } finally {
      setTimeout(() => {
        button.disabled = false;
        button.textContent = originalText;
      }, 1000);
    }
  }

  function createButton(id, text, format) {
    const button = document.createElement('button');

    button.id = id;
    button.type = 'button';
    button.textContent = text;
    button.addEventListener('click', () => copyRow(button, format));

    return button;
  }

  function createButtonContainer() {
    const container = document.createElement('div');

    container.id = BUTTON_CONTAINER_ID;
    container.appendChild(createButton(CSV_BUTTON_ID, 'Copy CSV', 'csv'));
    container.appendChild(createButton(TSV_BUTTON_ID, 'Copy TSV', 'tsv'));

    return container;
  }

  function isGoogleMapsPage() {
    return location.hostname.includes('google.com') && location.pathname.includes('/maps');
  }

  /*
   * Safe to call repeatedly.
   * This matters because MutationObserver can fire constantly on Google Maps.
   */
  function injectButtons() {
    if (!isGoogleMapsPage()) return;

    const panel = getPlacePanel();
    if (!panel) return;

    const heading = getHeading(panel);
    if (!heading) return;

    if (panel.querySelector(`#${BUTTON_CONTAINER_ID}`)) return;

    heading.insertAdjacentElement('afterend', createButtonContainer());
  }

  function observeGoogleMaps() {
    const observer = new MutationObserver(() => {
      injectButtons();
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true
    });

    injectButtons();
  }

  GM_addStyle(`
    #${BUTTON_CONTAINER_ID} {
      all: revert;
      display: flex;
      gap: 8px;
      margin-top: 8px;
      align-items: center;
    }

    #${CSV_BUTTON_ID},
    #${TSV_BUTTON_ID} {
      all: revert;
      display: inline-block;
      font-size: 14px;
      cursor: pointer;
      padding: 6px 10px;
    }

    #${CSV_BUTTON_ID}:disabled,
    #${TSV_BUTTON_ID}:disabled {
      cursor: wait;
      opacity: 0.7;
    }
  `);

  observeGoogleMaps();
})();
