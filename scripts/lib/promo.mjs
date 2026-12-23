// Sister-site side tab (owner 2026-12-22: "we need a pull to add priceprint for people to use"). A vertical tab
// on the right edge opens a small drawer with the owner's own free tools. Every page carries only the tab and a
// <template> with the drawer; site.js builds the drawer from it on the first open. To add a site later, add an
// entry to PROMO_SITES (plain text only, no em or en dashes); its link gets PROMO_UTM.
import { esc } from './html.mjs';

export const PROMO_UTM = 'utm_source=ebtnearby&utm_medium=referral&utm_campaign=sidetab';

export const PROMO_SITES = [
  {
    id: 'priceprint',
    name: 'PricePrint',
    url: 'https://priceprint.artivicolab.com/',
    text: 'Free and private: log what you pay at each store, compare prices and spot fake sales. No account. It runs in your browser.',
    cta: 'Open PricePrint',
  },
];

export const PROMO_LABEL = 'Grocery prices';

export const promoUrl = (s) => `${s.url}${s.url.includes('?') ? '&' : '?'}${PROMO_UTM}`;

const ext = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/></svg>';

/** The tab plus the drawer template. Hidden until site.js shows it, so nothing appears with JavaScript off. */
export function promoTab() {
  const sites = PROMO_SITES.map((s) => `<div class="promo-site"><h2>${esc(s.name)}</h2><p>${esc(s.text)}</p>`
    + `<a class="btn-gold promo-go" href="${esc(promoUrl(s))}" target="_blank" rel="noopener" data-site="${esc(s.id)}">${esc(s.cta)}${ext}</a></div>`).join('');
  return `<div id="promo" class="promo" hidden><button type="button" class="promo-tab" aria-expanded="false" aria-controls="promo-panel">${esc(PROMO_LABEL)}</button>`
    + `<template id="promo-tpl"><div id="promo-panel" class="promo-panel" role="region" aria-label="Free tools from our team">`
    + `<div class="promo-head"><p>Free tools from our team</p><button type="button" class="promo-x" aria-label="Close">Close</button></div>`
    + `${sites}<p class="promo-by">Made by the team behind EBTNearby. Not part of SNAP or any government program.</p></div></template></div>`;
}
