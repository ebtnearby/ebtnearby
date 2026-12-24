// EBT deposit dates: the date math (assets/js/deposit.js, shared by the page and the build), the data rules
// (scripts/lib/deposit-data.mjs) and, when dist/ exists, the built pages.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { DIST, SITE, STATES, STATE_BY_CODE } from '../lib/config.mjs';
import { calendarHtml, daysIn, keyOf, longDate, nextDeposit, ordinal, parts, shortLeft, windowStatus } from '../../assets/js/deposit.js';
import { DEPOSIT, DEPOSIT_CHECKED, SKIPPED } from '../lib/deposit-data.mjs';
import { DEPOSIT_HUB, depositModel, depositUrl } from '../lib/deposit.mjs';

const D = (y, m, d) => ({ y, m: m - 1, d }); // months 1 to 12 here, 0 to 11 in the code

test('ordinal: 1st 2nd 3rd 4th 11th 12th 13th 21st 22nd 23rd', () => {
  assert.deepEqual([1, 2, 3, 4, 10, 11, 12, 13, 21, 22, 23, 28].map(ordinal),
    ['1st', '2nd', '3rd', '4th', '10th', '11th', '12th', '13th', '21st', '22nd', '23rd', '28th']);
});

test('next deposit: later this month, today, or next month', () => {
  let n = nextDeposit(5, D(2026, 12, 2));
  assert.deepEqual([n.y, n.m, n.d, n.today, n.days], [2026, 11, 5, false, 3]);
  n = nextDeposit(5, D(2026, 12, 5));
  assert.ok(n.today && n.days === 0 && n.m === 11);
  n = nextDeposit(5, D(2026, 12, 6));
  assert.deepEqual([n.y, n.m, n.d], [2027, 0, 5], 'December rolls into next January');
  assert.equal(longDate(n), 'Tuesday, January 5, 2027');
});

test('next deposit: month ends and leap years', () => {
  let n = nextDeposit(28, D(2027, 1, 31));
  assert.deepEqual([n.y, n.m, n.d], [2027, 1, 28], 'Jan 31 -> Feb 28');
  n = nextDeposit(1, D(2027, 2, 28));
  assert.deepEqual([n.y, n.m, n.d, n.days], [2027, 2, 1, 1], 'Feb 28 2027 -> Mar 1, one day');
  n = nextDeposit(1, D(2028, 2, 28));
  assert.equal(n.days, 2, '2028 is a leap year: Feb 29 comes first');
  assert.equal(daysIn(2028, 1), 29);
  assert.equal(daysIn(2100, 1), 28);
  // A day a month does not have is never invented (no state uses one, but the math must hold).
  n = nextDeposit(31, D(2027, 2, 1));
  assert.deepEqual([n.y, n.m, n.d], [2027, 2, 31], 'no Feb 31: next is Mar 31');
  n = nextDeposit(30, D(2027, 1, 31));
  assert.deepEqual([n.y, n.m, n.d], [2027, 2, 30], 'Jan 31, day 30 -> skips February');
});

test('countdowns: window status, time parts and short words', () => {
  const a = windowStatus(1, 5, D(2026, 12, 3));
  assert.equal(a.open, true);
  assert.deepEqual([a.next.y, a.next.m, a.next.d], [2027, 0, 1], 'open: the next round is next month');
  const b = windowStatus(5, 23, D(2026, 12, 2));
  assert.equal(b.open, false);
  assert.deepEqual([b.next.m, b.next.d, b.next.days], [11, 5, 3], 'before: later this month');
  const c = windowStatus(1, 10, D(2026, 12, 24));
  assert.deepEqual([c.open, c.next.y, c.next.m, c.next.d], [false, 2027, 0, 1], 'after: next month');
  assert.equal(windowStatus(10, 10, D(2026, 12, 10)).open, true, 'single day: open on the day');
  assert.deepEqual(parts(((2 * 24 + 3) * 60 + 4) * 60e3 + 5e3), { d: 2, h: 3, m: 4, s: 5 });
  assert.deepEqual(parts(-5), { d: 0, h: 0, m: 0, s: 0 }, 'never negative');
  assert.equal(shortLeft(((7 * 24 + 19) * 60) * 60e3), '7 days 19 hr');
  assert.equal(shortLeft(24 * 3600e3), '1 day');
  assert.equal(shortLeft((5 * 60 + 12) * 60e3), '5 hr 12 min');
  assert.equal(shortLeft(12 * 60e3 + 30e3), '12 min');
  assert.equal(shortLeft(20e3), 'under a minute');
});

test('picker keys', () => {
  assert.equal(keyOf('digit', ['7']), '7');
  assert.equal(keyOf('letter', ['Q']), 'Q');
  assert.equal(keyOf('digits2', ['0']), null, 'two digits need both picks');
  assert.equal(keyOf('digits2', ['0', '7']), '07');
  assert.equal(keyOf('month-half', ['March', 'A-K']), 'March:A-K');
});

test('digit mapping: every state maps every possible key to one day', () => {
  for (const code of Object.keys(DEPOSIT)) {
    const m = depositModel(code); // throws on a missing or doubled key
    for (const d of Object.values(m.map)) assert.ok(d >= 1 && d <= 28, `${code} day ${d}`);
  }
  const ne = depositModel('NE');
  assert.deepEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map((k) => ne.map[k]), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
  assert.equal(depositModel('TX').map['03'], 1);
  assert.equal(depositModel('TX').map['96'], 28);
  assert.equal(depositModel('NM').map['27'], 14, 'the NM page\'s own example');
  assert.equal(depositModel('TN').map['89'], 18, 'the TN page\'s own example');
  assert.equal(depositModel('WI').map['8'], 14, 'the WI page\'s own example');
  assert.equal(depositModel('SC').map['1'], 11);
  assert.equal(depositModel('MO').map['April:L-Z'], 7);
  assert.equal(depositModel('KS').map.K, 5);
  assert.equal(depositModel('IA').map.K, 5);
  assert.equal(depositModel('ND').map.all, 1);
});

test('data rules: an official source, a checked date, no dashes, no unknown state', () => {
  for (const [code, d] of Object.entries(DEPOSIT)) {
    assert.ok(STATE_BY_CODE.has(code), code);
    assert.ok(!Object.hasOwn(SKIPPED, code), `${code} is both built and skipped`);
    for (const s of [d.source, ...(d.also || [])]) {
      assert.match(s.url, /^https:\/\//, `${code} source url`);
      assert.ok(s.name.length > 5, `${code} source name`);
      assert.doesNotMatch(s.url, /propel|providers|freshebt|wikipedia|blog/i, `${code}: not an official page`);
    }
    assert.match(d.checked || DEPOSIT_CHECKED, /^\d{4}-\d{2}-\d{2}$/);
    const text = JSON.stringify(d);
    assert.doesNotMatch(text, /[\u2013\u2014]|&mdash;|&ndash;/, `${code} has a dash`);
    for (const [, n] of d.phone) assert.match(n, /^[\d()\s-]+$/, `${code} phone`);
  }
  assert.equal(Object.keys(DEPOSIT).length + Object.keys(SKIPPED).length, STATES.length, 'every state is built or skipped with a reason');
});

test('calendar: a 7-column month with the deposit days and your day marked', () => {
  const h = calendarHtml(2026, 11, { 1: '1, 2', 5: '9, 0' }, 5);
  assert.equal((h.match(/<tr>/g) || []).length, 6, 'header + 5 weeks (December 2026 starts on a Tuesday)');
  assert.equal((h.match(/class="dc-dep"/g) || []).length, 1);
  assert.match(h, /class="dc-dep dc-mine"><span class="dc-d">5<\/span>/);
  assert.match(h, /<caption class="vh">December 2026<\/caption>/);
  assert.equal((h.match(/<td/g) || []).length % 7, 0);
});

// ---------------------------------------------------------------- built site
const has = fs.existsSync(path.join(DIST, 'index.html'));
const read = (p) => fs.readFileSync(path.join(DIST, p, 'index.html'), 'utf8');

test('built: one page per state with data, self canonical, in the sitemap, linked from the state page', { skip: !has && 'no dist/' }, () => {
  const sitemap = fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
  for (const st of STATES) {
    const url = depositUrl(st), file = path.join(DIST, url, 'index.html');
    if (!Object.hasOwn(DEPOSIT, st.code)) { assert.ok(!fs.existsSync(file), `${url} built without data`); continue; }
    const s = read(url);
    assert.ok(s.includes(`<link rel="canonical" href="${SITE.origin}${url}">`), `${url} canonical`);
    assert.ok(!/noindex/.test(s), `${url} noindex`);
    assert.ok(sitemap.includes(`<loc>${SITE.origin}${url}</loc>`), `${url} sitemap`);
    assert.ok(read(`/${st.slug}/`).includes(`href="${url}"`), `${url} not linked from the state page`);
    assert.match(s, /<h1>When does EBT reload in /);
    assert.ok(s.includes(DEPOSIT[st.code].source.url.replace(/&/g, '&amp;')), `${url} source`);
    assert.match(s, /<section id="dep-find" class="dp-card" data-private/, `${url} picker is private`);
    assert.match(s, /<table class="dtab">/, `${url} schedule table`);
    assert.match(s, /<table class="dcal">/, `${url} static calendar`);
    assert.match(s, /aria-live="polite"/);
    assert.match(s, /<script type="module" src="\/assets\/js\/deposit\.js\?v=/);
    assert.ok(!/<input|<select|<textarea/.test(s.replace(/<input id="q"[^>]*>/, '')), `${url} extra field`);
    assert.ok(!/[\u2013\u2014]/.test(s), `${url} dash`);
    const phones = DEPOSIT[st.code].phone.map(([, n]) => n);
    for (const m of s.matchAll(/href="tel:([^"]+)"/g)) assert.ok(phones.some((n) => n.replace(/[^\d+]/g, '') === m[1]), `${url} phone ${m[1]} not from the data`);
  }
  const hub = read(DEPOSIT_HUB);
  for (const code of Object.keys(DEPOSIT)) assert.ok(hub.includes(`href="${depositUrl(STATE_BY_CODE.get(code))}"`), `hub lists ${code}`);
  assert.ok(sitemap.includes(`<loc>${SITE.origin}${DEPOSIT_HUB}</loc>`));
});

test('built: the other pages do not load deposit.js', { skip: !has && 'no dist/' }, () => {
  for (const p of ['/', '/georgia/', '/georgia/fulton-county/', '/about/']) assert.ok(!read(p).includes('deposit.js'), p);
});
