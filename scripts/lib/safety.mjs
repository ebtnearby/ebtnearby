// Hard rules checked on every built page. A failure stops the build before anything is deployed.
//  - "Not affiliated with USDA or any state agency" in the header and the footer.
//  - No form that could collect EBT card numbers, PINs or balances: the only form is the home search
//    (no action, no method, an input with no name, so nothing is ever submitted), plus the pop-up's close form.
//  - No USDA or agency logos (no image whose path or alt names one).
//  - No map code or tiles in the page: Leaflet, map.js and tiles load only when a visitor opens a map.
//  - Analytics (CLAUDE.md "Analytics and consent"): no Google tag script (googletagmanager, gtag, analytics.js),
//    no other analytics or ads script; the only outside script allowed is the optional cookie-free Cloudflare
//    beacon. With GA4 on, every page loads the first-party sender ga.js (which holds the consent banner) before
//    site.js and has "Cookie settings" in the footer; the embed box carries its own consent-aware sender.
import { SITE } from './config.mjs';

const OUTSIDE_OK = /^https:\/\/static\.cloudflareinsights\.com\/beacon\.min\.js$/;
const TRACKERS = /googletagmanager\.com|google-analytics\.com\/(analytics|ga)\.js|\bgtag\(|GTM-[A-Z0-9]+|doubleclick\.net|googlesyndication|googleadservices|connect\.facebook\.net|hotjar|clarity\.ms|plausible\.io|segment\.(com|io)|mixpanel|fullstory|amplitude/i;

/** Analytics rules on one page. `ga4` is the build's GA4 id ('' when off); `embed` for the partner embed box. */
export function checkAnalytics(where, html, { ga4 = '', embed = false } = {}) {
  const fail = (why) => { throw new Error(`Analytics check failed on ${where}: ${why}`); };
  const t = html.match(TRACKERS);
  if (t) fail(`tracker or Google tag script not allowed: ${t[0]}`);
  for (const m of html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/gi)) {
    if (/^\//.test(m[1])) continue;
    if (!OUTSIDE_OK.test(m[1])) fail(`outside script not allowed: ${m[1]}`);
  }
  const sender = /<script>\(function\(\)\{var k="ebtn-owner";.*?s\.src="\/assets\/js\/ga\.js\?v=[^"]*";s\.dataset\.tid="(G-[A-Z0-9]+)";.*?<\/script>/.exec(html);
  if (!ga4) { if (sender || /google-analytics\.com/.test(html)) fail('GA4 is off but the page sends to Google Analytics'); return; }
  if (embed) {
    if (!html.includes('google-analytics.com/g/collect')) fail('embed sender missing');
    if (!/Europe\\\/|Europe\//.test(html) || !html.includes('webdriver')) fail('embed sender without the consent region or bot check');
    if (/document\.cookie/.test(html)) fail('embed sender must not set cookies');
    return;
  }
  if (!sender) fail('GA4 is on but the sender ga.js is missing');
  if (sender[1] !== ga4) fail(`ga.js has ${sender[1]}, the build uses ${ga4}`);
  const site = html.indexOf('/assets/js/site.js');
  if (site >= 0 && html.indexOf('/assets/js/ga.js') > site) fail('ga.js must load before site.js');
  const foot = html.slice(html.indexOf('<footer'), html.indexOf('</footer>'));
  if (!foot.includes('data-cookie-settings')) fail('"Cookie settings" link missing from the footer');
  if (/google-analytics\.com/.test(html.replace(sender[0], ''))) fail('a second analytics sender on the page');
}

export function checkPage(where, html, opts = {}) {
  checkAnalytics(where, html, opts);
  const fail = (why) => { throw new Error(`Safety check failed on ${where}: ${why}`); };

  const head = html.slice(html.indexOf('<header'), html.indexOf('</header>'));
  const foot = html.slice(html.indexOf('<footer'), html.indexOf('</footer>'));
  if (!head.includes(SITE.disclaimer)) fail('disclaimer missing from the header');
  if (!foot.includes(SITE.disclaimer)) fail('disclaimer missing from the footer');

  for (const m of html.matchAll(/<form\b[^>]*>/gi)) {
    const tag = m[0];
    const ok = /method="dialog"/.test(tag) || (/id="search"/.test(tag) && !/\b(action|method)=/.test(tag));
    if (!ok) fail(`form not allowed: ${tag}`);
  }
  for (const m of html.matchAll(/<(input|textarea|select)\b[^>]*>/gi)) {
    const tag = m[0];
    if (/\bname=/.test(tag)) fail(`named field (would be submitted): ${tag}`);
    if (!/id="q"/.test(tag)) fail(`field not allowed: ${tag}`);
    if (/card|pin\b|balance|ssn|password/i.test(tag)) fail(`field looks like it asks for card data: ${tag}`);
  }
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    if (/usda|fns|seal|logo-gov/i.test(m[0])) fail(`agency image: ${m[0]}`);
  }
  if (/type="password"/i.test(html)) fail('password field');
  if (/vendor\/leaflet|leaflet\.(js|css)|tile\.openstreetmap|\/assets\/js\/map\.js|\/assets\/css\/map\.css/.test(html)) fail('map code or tiles in the page HTML (maps load only on tap)');
}
