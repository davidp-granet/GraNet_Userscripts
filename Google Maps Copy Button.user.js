// ==UserScript==
// @name        Google Maps Copy Button
// @namespace   Violentmonkey Scripts
// @icon        https://www.google.com/images/branding/product/ico/web_maps_icon_32dp.ico
// @version     1.0.0
//
//              I have to match all of google because it's an SPA
// @match       https://*.google.com/*
//
// @grant       GM_setClipboard
// @grant       GM_addStyle
// @grant       GM_openInTab
//
// @author      Dave P
// @description Puts a 'Copy CSV' button into google maps
//
// @require     https://raw.githubusercontent.com/uzairfarooq/arrive/master/minified/arrive.min.js
// ==/UserScript==

GM_addStyle(`
  #injectedButtons > button {
    all: revert;
    font-size: large;
    cursor: pointer;
    margin-top: 5px;
    margin-right: 5px;
  }
`);

(function() {
  companyNameSelector = '[aria-label][role="main"] h1';

  formatResult = str => (str ?? '').trim();

  getCompanyName = _ => formatResult(document.querySelector(companyNameSelector).textContent);
  getAddress = _ => formatResult(document.querySelector('[data-item-id="address"]')?.getAttribute('aria-label')?.replace(/^Address:/, ''));
  getWebsite = _ => formatResult(document.querySelector('a[data-tooltip="Open website"]')?.href?.split('?')?.[0]);
  getEmailAddress = _ => ''; // Google maps doesn't have the email
  getPhoneNumber = _ => formatResult(document.querySelector('[data-item-id^="phone"]')?.getAttribute('aria-label')?.replace(/^Phone:/, ''));
  getState = _ => getAddress().match(/, (?<state>[A-Z]{2}) \d{5}/)?.groups?.state ?? 'IDK';
  getGoogleMapsURL = async function () {
    // Old way
    //document.URL.split('?')[0];

    // Hide the share dialog before it's shown
    document.head.insertAdjacentHTML('beforeEnd', `
      <style id="tempStyles">
        [jsaction="modal.backgroundClick"], :has(+[jsaction="modal.backgroundClick"]), #container {
          visibility: hidden;
        }
      </style>
    `);

    // Open the share dialog
    document.querySelector('[aria-label="Share"]').click();

    // Get the short URL
    let shortURL = '';

    const urlTextbox = await document.arrive('input[readonly][type="text"]', {existing: true, timeout: 500});

    if (urlTextbox) {
      shortURL = urlTextbox.value;
    } else {
      const allSpans = document.querySelectorAll('span');
      for (const elem of allSpans) {
        let possibleURL = elem.textContent.trim();
        if (possibleURL.startsWith('https://maps.app.goo.gl/')) {
          shortURL = possibleURL;
          break;
        }
      }
    }

    // Close share dialog and remove css to hide it
    document.querySelector('[aria-label="Close"]').click();
    document.getElementById('tempStyles').remove();

    return shortURL;
  };

  generateCSV = async function () {
    return (
      getCompanyName() + '\t' +
      getEmailAddress() + '\t' +
      getPhoneNumber() + '\t' +
      getWebsite() + '\t' +
      getAddress() + '\t' +
      getState() + '\t' +
      await getGoogleMapsURL()
    );
  };

  generateJSON = async function () {
    return JSON.stringify({
      getCompanyName: getCompanyName(),
      getEmailAddress: getEmailAddress(),
      getPhoneNumber: getPhoneNumber(),
      getWebsite: getWebsite(),
      getAddress: getAddress(),
      getState: getState(),
      getGoogleMapsURL: await getGoogleMapsURL()
    });
  };

  copyCSV = async function() {
    GM_setClipboard(await generateCSV(), 'text', () => {});
  };

  openSite = async function() {
    GM_openInTab(getWebsite() + '#base64=' + btoa(await generateJSON()));
  }

  injectButtons = _ => {
    document.querySelector(companyNameSelector + ':not(:has(+#injectedButtons))')?.insertAdjacentHTML('afterEnd', `
      <div id="injectedButtons">
        <button onclick="copyCSV()">Copy CSV</button>
        <button onclick="openSite()">Open</button>
      </div>
    `);
  };

  document.arrive('h1', {existing: true}, elem => {
    // Only run on Google Maps
    if (!document.URL.includes('google.com/maps')) return;

    injectButtons();

    // Bastards remove my button sometimes
    document.leave('#injectedButtons', injectButtons)
  });

})();
