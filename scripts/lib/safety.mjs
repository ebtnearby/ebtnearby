// Hard rules checked on every built page. A failure stops the build before anything is deployed.
//  - "Not affiliated with USDA or any state agency" in the header and the footer.
//  - No form that could collect EBT card numbers, PINs or balances: the only form is the home search
//    (no action, no method, an input with no name, so nothing is ever submitted), plus the pop-up's close form.
//  - No USDA or agency logos (no image whose path or alt names one).
//  - No map code or tiles in the page: Leaflet, map.js and tiles load only when a visitor opens a map.
import { SITE } from './config.mjs';

export function checkPage(where, html) {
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
