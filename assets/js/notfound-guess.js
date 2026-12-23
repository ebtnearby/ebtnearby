// The 404 page's guesses (notfound.js): read a missing address and work out what the visitor wanted.
// Pure module, no DOM and no network, so scripts/tests/notfound.test.mjs runs it in Node.
// parseMissing() finds a state (slug, name, 2-letter code, a near spelling), a ZIP code, store type words,
// incentive and new/closed words and the words left (a town, county or chain). suggest() turns that and the
// build's indexes (#nf-data inline, /nf/<st>.json, /nf/towns/<a>.json) into "Did you mean" links, best first.
// Every link comes from those indexes, so it points at a page that exists in this build.

/** Same as scripts/lib/config.mjs slugify(). */
export function slugify(s) {
  return String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ')
    .replace(/['\u2019.]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'x';
}

/** Edit distance (insert, delete, substitute, swap two neighbours: "georiga" is 1 from "georgia"), stopping early above max. */
export function editDistance(a, b, max = 9) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let pp = null, prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (pp && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], pp[j - 2] + 1);
      if (cur[j] < low) low = cur[j];
    }
    if (low > max) return max + 1;
    pp = prev; prev = cur;
  }
  return prev[b.length];
}

const decode = (s) => { try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch { return s; } };
const wordsOf = (s) => slugify(decode(String(s || '')).replace(/\.(s?html?|php|aspx?|jsp)$/i, '')).split('-').filter((w) => w && w !== 'x');

// Store type words -> type code (the slugs come from the build: #nf-data ty).
const KIND = {
  supermarket: 'SM', supermarkets: 'SM',
  superstore: 'SS', superstores: 'SS', super: 'SS', supercenter: 'SS', wholesale: 'SS',
  grocery: 'GR', groceries: 'GR', grocer: 'GR', grocers: 'GR',
  farmers: 'FM', farmer: 'FM', farm: 'FM', farms: 'FM', market: 'FM', markets: 'FM', farmersmarket: 'FM', farmersmarkets: 'FM', produce: 'FM',
  specialty: 'SP', bakery: 'SP', bakeries: 'SP', butcher: 'SP', meat: 'SP', seafood: 'SP',
  convenience: 'CV', gas: 'CV',
  restaurant: 'RM', restaurants: 'RM', meals: 'RM', meal: 'RM', rmp: 'RM', prepared: 'RM',
};
// Topic words -> a topic: incentive pages, new or stopped stores, and the fixed national pages.
const TOPIC = {
  incentive: 'inc', incentives: 'inc', gusnip: 'inc', double: 'inc', doubleup: 'inc', bucks: 'inc', bonus: 'inc', nutrition: 'inc',
  new: 'new', newest: 'new', added: 'new', opened: 'new', joined: 'new', latest: 'new', recent: 'new',
  closed: 'closed', closing: 'closed', stopped: 'closed', removed: 'closed', dropped: 'closed',
  chains: '/chains/', chain: '/chains/', brands: '/chains/',
  about: '/about/', privacy: '/about/', contact: '/about/',
  safety: '/ebt-card-safety/', scam: '/ebt-card-safety/', scams: '/ebt-card-safety/', skimming: '/ebt-card-safety/', skimmer: '/ebt-card-safety/', skimmed: '/ebt-card-safety/', stolen: '/ebt-card-safety/', fraud: '/ebt-card-safety/', protect: '/ebt-card-safety/',
  balance: '/ebt-card-safety/', partners: '/partners/', partner: '/partners/', foodbank: '/partners/', caseworker: '/partners/', caseworkers: '/partners/', embed: '/partners/', churches: '/partners/',
  saved: '/my-stores/', favorites: '/my-stores/', bookmarks: '/my-stores/', mystores: '/my-stores/',
};
// Addresses bots probe ("/wp-admin/", "/.env"): no guesses, no search.
const JUNK = new Set(['wp', 'admin', 'wordpress', 'login', 'xmlrpc', 'env', 'git', 'cgi', 'bin', 'phpmyadmin', 'config', 'backup', 'shell', 'api', 'graphql', 'vendor', 'node', 'modules', 'sign', 'signin', 'signup', 'register', 'account', 'logout', 'password', 'user', 'users', 'cart', 'checkout']);
// Words that say nothing about the place ("where-can-i-use-ebt-near-me").
const NOISE = new Set(['ebt', 'snap', 'store', 'stores', 'shop', 'shops', 'near', 'me', 'nearby', 'food', 'stamp', 'stamps', 'accept', 'accepts', 'accepting', 'accepted',
  'take', 'takes', 'taking', 'that', 'which', 'where', 'what', 'who', 'can', 'i', 'use', 'my', 'the', 'in', 'of', 'and', 'for', 'at', 'to', 'a', 'an', 'is', 'are', 'does', 'do',
  'with', 'card', 'cards', 'benefits', 'html', 'htm', 'php', 'index', 'www', 'page', 'pages', 'list', 'lists', 'retailer', 'retailers', 'location', 'locations', 'open',
  'state', 'states', 'us', 'usa', 'all', 'by', 'or', 'on', 'pin', 'get', 'find', 'finder', 'search', 'zip', 'zipcode', 'code', 'utm', 'source', 'amp', 'program', 'programs', 'ebtnearby', 'com']);
// Words that end a county name; optional when matching ("fulton" finds Fulton County).
const COUNTY_END = new Set(['county', 'co', 'cnty', 'parish', 'borough', 'census', 'area', 'municipality']);
// Same word written two ways in place names (st-louis, fort-collins, mt-pleasant).
const SHORT = { saint: 'st', sainte: 'ste', fort: 'ft', mount: 'mt', mountain: 'mtn', point: 'pt', port: 'pt', heights: 'hts', north: 'n', south: 's', east: 'e', west: 'w', lake: 'lk', beach: 'bch' };
/** State codes that are also words: a code only as a whole path part, never at the end of one ("bangor-me"). */
const CODE_WORDS = new Set(['in', 'or', 'me', 'hi', 'ok', 'oh', 'de', 'la', 'al', 'co', 'ma', 'pa', 'id', 'mo', 'ms', 'mt', 'ct', 'ne']);
// Words that are a type or topic only when nothing but site words follow them in the same part:
// "new-snap-retailers" and "super-stores" yes, "new-orleans" and "super-foods" no.
const ONLY_LAST = new Set(['new', 'super', 'double']);

const normSlug = (slug) => slug.split('-').filter((w) => !COUNTY_END.has(w) || slug === w).map((w) => SHORT[w] || w).join('');
export const nice = (slug) => slug.split('-').map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');

/**
 * What a missing address names: { st, stHow, zip, kinds: [code], topics: [topic], segs: [[word]], cityWords: [[word]], rest: [word] }.
 * states: [[code, name, slug]] (#nf-data s). cityWords are each part's words once the state and site words are
 * gone; rest is what no rule explains (a town, county or chain name, or junk).
 */
export function parseMissing(pathname = '/', states = []) {
  const segs = String(pathname).split('/').filter(Boolean).map(wordsOf).filter((w) => w.length);
  const out = { st: null, stHow: null, zip: null, kinds: [], topics: [], segs, whole: [], cityWords: [], rest: [], hint: null, junk: false };
  if (segs.flat().some((w) => JUNK.has(w))) { out.junk = true; out.segs = []; return out; }
  for (const w of segs.flat()) if (!out.zip && /^\d{5}$/.test(w)) out.zip = w;
  const names = states.map(([code, name]) => [code, wordsOf(name)]).flatMap(([c, w]) => (w[0] === 'u' && w[1] === 's' ? [[c, w], [c, w.slice(2)]] : [[c, w]]))
    .sort((a, b) => b[1].length - a[1].length);
  const codes = new Set(states.map(([c]) => c.toLowerCase()));
  const used = new Set(); // "seg:word" taken by the state
  const take = (st, how, keys) => { if (!out.st) { out.st = st; out.stHow = how; } if (out.st === st) keys.forEach((k) => used.add(k)); };
  // A whole part that is a code ("/ga/atlanta/"), a state name anywhere ("atlanta-georgia"), a code at the end of a
  // part ("atlanta-ga") unless the code is also a word, then a name 1 or 2 edits off ("georiga", "pensylvania").
  segs.forEach((w, i) => { if (w.length === 1 && codes.has(w[0])) take(w[0].toUpperCase(), 'code', [`${i}:0`]); });
  segs.forEach((w, i) => {
    for (const [st, nw] of names) for (let j = 0; j + nw.length <= w.length; j++) {
      if (nw.every((x, k) => w[j + k] === x) && !nw.some((_, k) => used.has(`${i}:${j + k}`))) take(st, 'name', nw.map((_, k) => `${i}:${j + k}`));
    }
  });
  segs.forEach((w, i) => {
    const last = w[w.length - 1];
    if (w.length > 1 && codes.has(last)) {
      if (!CODE_WORDS.has(last)) take(last.toUpperCase(), 'code', [`${i}:${w.length - 1}`]);
      else if (!NOISE.has(w[w.length - 2])) out.hint ||= last.toUpperCase(); // "bangor-me": a hint for the town search only
    }
  });
  if (!out.st) {
    let best = null;
    segs.forEach((w, i) => {
      const tries = [[w.join(''), w.map((_, k) => `${i}:${k}`)], ...w.map((x, k) => [x, [`${i}:${k}`]])];
      for (const [s, keys] of tries) {
        if (s.length < 5 || NOISE.has(s) || KIND[s] || TOPIC[s]) continue;
        for (const [st, nw] of names) {
          const n = nw.join(''), d = editDistance(s, n, 2);
          if (d <= (n.length >= 8 ? 2 : 1) && (!best || d < best.d)) best = { st, d, keys };
        }
      }
    });
    if (best) take(best.st, 'near', best.keys);
  }
  const kinds = new Set(), topics = new Set();
  segs.forEach((w, i) => {
    const left = [];
    w.forEach((x, k) => {
      if (used.has(`${i}:${k}`) || /^\d+$/.test(x) || NOISE.has(x)) return;
      const counts = !ONLY_LAST.has(x) || w.slice(k + 1).every((y) => NOISE.has(y) || KIND[y] || TOPIC[y]);
      if (KIND[x] && counts) kinds.add(KIND[x]);
      if (TOPIC[x] && counts) topics.add(TOPIC[x]);
      left.push(x);
    });
    if (left.length) out.cityWords.push(left);
    // The whole part, state words kept, when it is more than the state ("virginia-beach", "kansas-city").
    const keep = w.filter((x) => !NOISE.has(x));
    if (keep.length > 1 && w.some((_, k) => !used.has(`${i}:${k}`))) out.whole.push(keep);
  });
  // "farmers market" is one kind; "super store" too; "my stores" is the saved list.
  if (kinds.has('SS') && kinds.has('FM') && !segs.flat().includes('super')) kinds.delete('SS');
  if (segs.some((w) => w.join('-') === 'my-stores')) topics.add('/my-stores/');
  out.kinds = [...kinds];
  out.topics = [...topics];
  out.rest = out.cityWords.flat().filter((x) => !KIND[x] && !TOPIC[x] && !COUNTY_END.has(x) && x !== 'city' && x !== 'town');
  return out;
}

/** Candidate strings from the words: each part, every run of up to 4 words in a part (a little worse), all words. */
function candidates(cityWords, segs) {
  const cands = new Map();
  const put = (w, extra) => { const c = w.join('-'); if (c.length >= 3 && (!cands.has(c) || cands.get(c) > extra)) cands.set(c, extra); };
  for (const w of cityWords) {
    put(w, 0);
    for (let i = 0; i < w.length; i++) for (let j = i + 1; j <= Math.min(w.length, i + 4); j++) put(w.slice(i, j), 0.3);
  }
  // A whole part with the state words still in it ("virginia-beach", "kansas-city", "new-york-city").
  for (const w of segs || []) put(w, 0.1);
  const all = cityWords.flat();
  if (all.length > 1) put(all, 0);
  return cands;
}

/** Slugs closest to the words: [{ i, d }] best first (i the index in slugs, d 0 exact, about 1 per edit). */
export function matchPlaces(cityWords, slugs, { segs = null, max = 5 } = {}) {
  const cands = [...candidates(cityWords, segs)].map(([c, extra]) => [normSlug(c), c.replace(/-/g, ''), extra]);
  const hits = [];
  slugs.forEach((slug, i) => {
    let best = 99;
    const sn = normSlug(slug), sj = slug.replace(/-/g, '');
    for (const [cn, cj, extra] of cands) {
      if (cn === sn || cj === sj) { best = Math.min(best, extra); continue; }
      const lim = Math.max(1, Math.floor(Math.min(cn.length, sn.length) / 4));
      const d = Math.min(editDistance(cn, sn, lim), editDistance(cj, sj, lim));
      if (d <= lim) best = Math.min(best, d + extra);
      // "atlant" for Atlanta; a longer typed name that starts with the place ("new-york-city" for New York).
      if (cn.length >= 4 && sn.startsWith(cn)) best = Math.min(best, 1 + (sn.length - cn.length) / 10 + extra);
      else if (sn.length >= 5 && cn.startsWith(sn)) best = Math.min(best, 1.5 + extra);
    }
    if (best < 99) hits.push({ i, d: best });
  });
  return hits.sort((a, b) => a.d - b.d || slugs[a.i].length - slugs[b.i].length).slice(0, max);
}

/** The chain the words name: { slug, name, d } or null. chains: [[slug, name]] (#nf-data ch). */
export function matchChain(segs, chains) {
  let best = null;
  for (const w of segs) {
    for (let i = 0; i < w.length; i++) for (let j = i + 1; j <= Math.min(w.length, i + 4); j++) {
      const c = w.slice(i, j).join('');
      if (c.length < 3) continue;
      for (const [slug, name] of chains) {
        const sj = slug.replace(/-/g, '');
        const lim = sj.length >= 8 ? 2 : sj.length >= 5 ? 1 : 0;
        const d = c === sj ? 0 : editDistance(c, sj, lim);
        if (d <= lim && (!best || d < best.d || (d === best.d && sj.length > best.slug.length))) best = { slug, name, d, words: w.slice(i, j) };
      }
    }
  }
  return best;
}

const TOPIC_PAGE = { inc: 'snap-incentives', new: 'new-snap-retailers', closed: 'stopped-accepting-snap' };
const TOPIC_LABEL = { inc: 'SNAP incentive stores', new: 'New stores that take EBT', closed: 'Stores that stopped taking EBT' };

/**
 * "Did you mean" links, best first, at most max: [{ href, label, kind, why, score }].
 * g: parseMissing(); data: #nf-data { s, ch, p, ty }; ctx: { st: the guessed state's /nf/<st>.json,
 * zip: { st, zip } the state the ZIP shard named, letters: { slug: [name, ST, target, ...] } for no state }.
 * Also returns the words to put in the search box: suggest(...).query.
 */
export function suggest(g, data = {}, ctx = {}, max = 8) {
  const out = [], seen = new Set();
  const add = (score, href, label, kind, why = '') => { if (href && !seen.has(href)) { seen.add(href); out.push({ score, href, label, kind, why }); } };
  const states = data.s || [], fixed = data.p || [], types = data.ty || [];
  const stOf = (code) => states.find(([c]) => c === code);
  const st = ctx.zip?.st || (g.st && stOf(g.st) ? g.st : null);
  const S = st && stOf(st), base = S ? `/${S[2]}/` : null;
  const ix = st && ctx.st;
  // Index entries are [slug, name, target?]: no target is the place's own page, otherwise an address under the
  // state page (a county page, or the section of a page that lists a place with no page of its own).
  const name = (e) => e[1] || nice(e[0]);
  const own = (e) => e.length < 3;
  const href = (e) => (own(e) ? `${base}${e[0]}/` : `${base}${e[2]}`);
  const countyOf = (target) => { const c = ix.c.find((x) => own(x) && target.startsWith(`${x[0]}/`)); return c ? name(c) : null; };
  // A place with no page: "Luthersville, GA: on the Meriwether County page"; a city the county page already lists
  // in full (Fort Wayne): "Fort Wayne, IN: Allen County page".
  const placeAdd = (score, e, kind, why) => {
    if (own(e)) { add(score, href(e), `Stores in ${name(e)}, ${st}`, kind, why); return; }
    const county = countyOf(e[2]), section = e[2].includes('#');
    if (county && !section) add(score, href(e), `${name(e)}, ${st}: ${county} page`, kind, `The ${county} page lists every store in ${name(e)}`);
    else add(score, href(e), `${name(e)}, ${st}: on the ${county || S[1]} page`, kind, `${name(e)} has only a few stores; they are listed on the ${county || S[1]} page`);
  };
  let placeHit = false, placeNear = false, pageHit = false, explained = false;

  // A ZIP code: its ZIP area page, else the town or county page that lists it.
  if (g.zip && ix) {
    const z = ix.z?.[g.zip], t = z && ix.t[z[0]];
    if (t && z[1] != null) add(100, `${base}${z[1]}`, `Stores in ZIP ${g.zip} (${name(t)}, ${st})`, 'zip', z[1].includes('#') ? `Listed on the ${name(t)} page` : 'ZIP code page');
    if (t) placeAdd(98, t, 'town', `ZIP ${g.zip} is in ${name(t)}`);
    if (t) placeHit = explained = true;
  }
  const zipFound = !!(g.zip && ix && ix.z?.[g.zip]);
  // A chain ("does-walmart-take-ebt", "dollar-general", "wallmart").
  const chain = matchChain(g.segs, data.ch || []);
  if (chain) {
    const shaped = g.segs.flat().some((w) => ['does', 'take', 'takes', 'accept', 'accepts'].includes(w));
    // The chain in the guessed state ("/alabama/dollar-general/", "/al/dolar-general/"), when that page is built.
    const inState = ix?.h?.[chain.slug];
    if (inState) add(97 - chain.d * 6, `${base}${inState}/`, `${chain.name} stores that take EBT in ${S[1]}`, 'chain_state', chain.d ? 'Closest chain name' : `${chain.name} in ${S[1]}`);
    add((shaped ? 96 : 90) - chain.d * 6, `/does-${chain.slug}-take-ebt/`, `Does ${chain.name} take EBT?`, 'chain', chain.d ? 'Closest chain name' : 'Chain page');
    explained = true;
  }
  const chainWords = new Set(chain && chain.d === 0 ? chain.words : []);
  const rest = g.rest.filter((w) => !chainWords.has(w));
  // Towns and counties of the state.
  if (ix && (rest.length || g.whole.length)) {
    const words = g.cityWords.map((w) => w.filter((x) => !chainWords.has(x))).filter((w) => w.length);
    const counties = matchPlaces(words, ix.c.map((c) => c[0]), { segs: g.whole, max: 3 });
    // A town listed in a section (no page of its own) counts 1.2 edits worse, so "los-angles" (a spelling in the feed, folded
    // into its county) puts the Los Angeles page first.
    const towns = matchPlaces(words, ix.t.map((t) => t[0]), { segs: g.whole, max: 6 }).map((h) => (own(ix.t[h.i]) || !ix.t[h.i][2].includes('#') ? h : { ...h, raw: h.d, d: h.d + 1.2 }));
    const saysCounty = g.segs.flat().some((w) => COUNTY_END.has(w));
    const all = [...counties.map((h) => ({ ...h, c: true })), ...towns].sort((a, b) => (a.d + (a.c && !saysCounty ? 0.05 : 0)) - (b.d + (b.c && !saysCounty ? 0.05 : 0)));
    for (const h of all) {
      const sc = 95 - h.d * 8;
      placeAdd(sc, h.c ? ix.c[h.i] : ix.t[h.i], h.c ? 'county' : 'town', h.d ? `Closest ${h.c ? 'county' : 'town'} name` : `${h.c ? 'County' : 'Town'} page`);
      if ((h.raw ?? h.d) < 1) placeHit = explained = true;
      if ((h.raw ?? h.d) <= 1.5) placeNear = true;
    }
  }
  // Store types, incentives, new and stopped stores: the state's page or section (k), else the national page.
  const k = ix?.k || {};
  for (const code of g.kinds) {
    const t = types.find((x) => x[1] === code);
    if (!t) continue;
    const rmp = code === 'RM' && fixed.find(([p]) => p === '/restaurant-meals-program/');
    if (st && k[t[0]]) add(placeHit ? 88 : 92, k[t[0]], `${t[2]} that take EBT in ${S[1]}`, 'type', k[t[0]].startsWith('/restaurant-meals-program/') ? 'Listed on the national page' : k[t[0]].includes('#') ? `Listed on the ${S[1]} page` : 'Store type page');
    else if (!st && rmp) add(89, rmp[0], rmp[1], 'type', 'National page');
    else if (!st) add(72, '/#states', `${t[2]}: pick your state on the home page`, 'type', 'Browse by kind of store');
    explained = true;
  }
  for (const tp of g.topics) {
    if (TOPIC_PAGE[tp]) {
      const slug = TOPIC_PAGE[tp], nat = fixed.find(([p]) => p === `/${slug}/`);
      if (st && k[slug]) add(placeHit ? 88 : 91, k[slug], `${TOPIC_LABEL[tp]} in ${S[1]}`, 'topic', k[slug].includes('#') ? 'Listed on the national page' : 'State page');
      if (nat) add(st ? 70 : 89, nat[0], `${TOPIC_LABEL[tp]}${st ? ', all states' : ''}`, 'topic', 'National page');
    } else {
      const p = fixed.find(([x]) => x === tp);
      if (p) { add(88, p[0], p[1], 'page', 'Page'); pageHit = true; }
    }
    explained = true;
  }
  // The state page.
  if (S) {
    const missed = rest.length && !placeHit && !placeNear && !chain;
    add(missed ? 90 : 85, base, `Stores that take EBT in ${S[1]}`, 'state',
      missed ? `No town or county matches "${rest.join(' ')}" in ${S[1]}; the state page lists every county` : 'State page');
    explained = true;
  }
  // No state: towns and counties by name in every state (the first-letter files).
  if (!st && rest.length && ctx.letters) {
    const slugs = Object.keys(ctx.letters);
    for (const { i, d } of matchPlaces(g.cityWords, slugs, { segs: g.whole, max: 4 })) {
      const e = ctx.letters[slugs[i]], nm = e[0] || nice(slugs[i]);
      for (let j = 1; j + 1 < e.length && j < 7; j += 2) {
        const s = stOf(e[j]);
        if (!s) continue;
        const target = e[j + 1], page = target === '=';
        const where = page ? '' : /^[a-z0-9-]+\//.test(target) ? nice(target.split('/')[0]) : s[1];
        add((e[j] === g.hint ? 84 : 80) - d * 8 - (page ? 0 : 2), page ? `/${s[2]}/${slugs[i]}/` : `/${s[2]}/${target}`,
          page ? `Stores in ${nm}, ${e[j]}` : `${nm}, ${e[j]}: on the ${where} page`, /county|parish|borough/.test(slugs[i]) ? 'county' : 'town',
          d ? 'Closest place name' : page ? 'Place page' : `${nm} is listed on the ${where} page`);
      }
      if (d < 1) placeHit = explained = true;
    }
  }
  // Fixed national pages whose address is 1 or 2 edits off ("/abuot/", "/chain/", "/my-store/").
  const flat = g.segs.flat().join('');
  if (flat.length >= 4) for (const [p, label] of fixed) {
    const kj = p.replace(/[^a-z0-9]/g, '');
    const d = editDistance(flat, kj, 2);
    if (d <= 2 && kj.length >= 5) { add(87 - d * 6, p, label, 'page', d ? 'Closest address' : 'Page'); explained = pageHit = true; }
  }
  // A state guessed only by its name 1 or 2 edits off, with nothing else: still the state page (added above).
  const list = out.sort((a, b) => b.score - a.score).slice(0, max);
  // The search box: the ZIP, or the words nothing explained (letters only, so junk gets no search).
  let query = '';
  if (g.zip) query = g.zip;
  else if (rest.length && !placeHit && !placeNear && !pageHit && !chain && rest.every((w) => /^[a-z]+$/.test(w)) && rest.join('').length >= 3) query = rest.join(' ').slice(0, 60);
  list.query = query;
  list.explained = explained;
  list.zipMissing = !!g.zip && !zipFound;
  return list;
}
