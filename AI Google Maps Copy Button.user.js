// ==UserScript==
// @name        Google Maps Copy CSV Button
// @namespace   Violentmonkey Scripts
// @icon        https://www.google.com/images/branding/product/ico/web_maps_icon_32dp.ico
// @version     1.0.0
// @description Adds a Copy CSV button to Google Maps business/place listings.
// @author      Dave P
//
// Google Maps is a single-page app, so normal page loads do not always happen
// when moving between listings. The script uses a MutationObserver to re-check
// the page as Google Maps changes the DOM.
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

  const BUTTON_ID = 'gm-copy-csv-button';

  /*
   * Column order for the copied CSV row:
   *
   * Company Name, Email, Phone, Website, Address, Google Maps URL
   *
   * Google Maps usually does not expose an email address, so Email is left blank.
   */

  function clean(value) {
    return (value ?? '').trim();
  }

  /*
   * Escapes one value for proper CSV.
   *
   * Rules:
   * - If the value contains a comma, quote, newline, or carriage return, wrap it in quotes.
   * - Quotes inside quoted values are escaped by doubling them.
   */
  function escapeCSV(value) {
    const text = clean(value);

    if (/[",\n\r]/.test(text)) {
      return `"${text.replaceAll('"', '""')}"`;
    }

    return text;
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

  /*
   * Google Maps place/business panels usually live inside [role="main"].
   * Keeping reads scoped to the main panel reduces accidental matches elsewhere.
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

  async function copyPlaceCSV(button) {
    const originalText = button.textContent;

    try {
      button.disabled = true;
      button.textContent = 'Copying...';

      const record = await getPlaceRecord();
      const csv = toCSVRow(record);

      GM_setClipboard(csv, 'text');

      button.textContent = 'Copied';
    } catch (error) {
      console.error('[Google Maps Copy CSV Button]', error);
      button.textContent = 'Failed';
    } finally {
      setTimeout(() => {
        button.disabled = false;
        button.textContent = originalText;
      }, 1000);
    }
  }

  function createCopyButton() {
    const button = document.createElement('button');

    button.id = BUTTON_ID;
    button.type = 'button';
    button.textContent = 'Copy CSV';
    button.addEventListener('click', () => copyPlaceCSV(button));

    return button;
  }

  function isGoogleMapsPage() {
    return location.hostname.includes('google.com') && location.pathname.includes('/maps');
  }

  /*
   * Safe to call repeatedly.
   * This matters because MutationObserver can fire constantly on Google Maps.
   */
  function injectButton() {
    if (!isGoogleMapsPage()) return;

    const panel = getPlacePanel();
    if (!panel) return;

    const heading = getHeading(panel);
    if (!heading) return;

    if (panel.querySelector(`#${BUTTON_ID}`)) return;

    heading.insertAdjacentElement('afterend', createCopyButton());
  }

  function observeGoogleMaps() {
    const observer = new MutationObserver(() => {
      injectButton();
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true
    });

    injectButton();
  }

  GM_addStyle(`
    #${BUTTON_ID} {
      all: revert;
      display: inline-block;
      font-size: 14px;
      cursor: pointer;
      margin-top: 8px;
      padding: 6px 10px;
    }

    #${BUTTON_ID}:disabled {
      cursor: wait;
      opacity: 0.7;
    }
  `);

  observeGoogleMaps();
})();
