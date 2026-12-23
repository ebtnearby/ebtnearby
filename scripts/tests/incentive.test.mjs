// SNAP incentive badge and filter chip: wording, markup, the event parameter, and (with dist/) the built pages.
// The browser check is in incentive.browser.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { DIST, ROOT } from '../lib/config.mjs';
import { filters, incentiveNote, storeItem } from '../lib/html.mjs';

const base = { id: 1, n: 'Corner Market', a: '1 Main St', ci: 'Tulsa', st: 'OK', co: 'Tulsa', z: '74103', t: 'GR', lat: 36.1, lon: -96, p: 0 };

test('incentive note: program and grantee as USDA lists them, no amount, no brand', () => {
  assert.equal(incentiveNote({ inc: 'GusNIP', g: 'Hunger Free Oklahoma Inc.' }),
    'This store is in a SNAP incentive program (GusNIP, run by Hunger Free Oklahoma Inc.). Ask at the register how it works here.');
  assert.equal(incentiveNote({ inc: 'Waiver', g: '' }),
    'This store is in a SNAP incentive program (a SNAP waiver program). Ask at the register how it works here.');
  for (const s of [incentiveNote({ inc: 'GusNIP', g: 'X' }), incentiveNote({ inc: 'Waiver' })]) {
    assert.ok(!/\$|\d+%|double up|food bucks/i.test(s), s);
  }
});

test('store card: badge with text and icon only for incentive stores', () => {
  const on = storeItem({ ...base, inc: 'GusNIP', g: 'Hunger Free Oklahoma Inc.' });
  assert.match(on, /<span class="xp" title="This store is in a SNAP incentive program \(GusNIP, run by Hunger Free Oklahoma Inc\.\)\. Ask at the register how it works here\."><svg[^>]*aria-hidden="true"[\s\S]*?<\/svg>Extra produce money<\/span>/);
  assert.match(on, /<span class="tags"><span class="tt tt-GR">/);
  const off = storeItem({ ...base, inc: '', g: '' });
  assert.ok(!off.includes('class="xp"') && !off.includes('class="tags"'));
});

test('filter row: the incentive chip only when the list has one', () => {
  const counts = new Map([['GR', 3], ['CV', 2]]);
  assert.ok(!filters(counts).includes('data-inc'));
  assert.ok(!filters(counts, 0).includes('data-inc'));
  assert.match(filters(counts, 2), /<button type="button" class="f-inc" data-inc aria-pressed="false"><svg[\s\S]*?<\/svg>Extra produce money <i>2<\/i><\/button><\/div>$/);
});

test('site.js mirrors the wording and sends the incentive state with filter_select (CLAUDE.md lists it)', () => {
  const js = fs.readFileSync(path.join(ROOT, 'assets/js/site.js'), 'utf8');
  assert.match(js, /track\('filter_select', \{ store_type: t \|\| 'all', incentive: inc, shown \}\)/);
  assert.ok(js.includes('Extra produce money') && js.includes('Ask at the register how it works here.'));
  const md = fs.readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8');
  const row = md.split('\n').find((l) => l.startsWith('| `filter_select`'));
  assert.ok(row && row.includes('`incentive`'), 'CLAUDE.md filter_select row names the incentive parameter');
  const bar = md.split('\n').find((l) => l.startsWith('|') && l.includes('`search_bar_use`'));
  assert.ok(bar && bar.includes('`incentive`'), 'CLAUDE.md search_bar_use row names type incentive');
});

const built = fs.existsSync(path.join(DIST, 'index.html'));
test('built pages: chip count equals the badges in the list, and pages without one have no chip', { skip: !built && 'no dist/' }, () => {
  let withChip = 0, checked = 0;
  for (const p of ['oklahoma/muskogee-county', 'oklahoma/tulsa-county', 'oklahoma/tulsa', 'indiana/marion-county', 'georgia/fulton-county', 'georgia/atlanta']) {
    const f = path.join(DIST, p, 'index.html');
    if (!fs.existsSync(f)) continue;
    const html = fs.readFileSync(f, 'utf8');
    const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
    const badges = (main.match(/<span class="xp" /g) || []).length;
    const chip = main.match(/data-inc aria-pressed="false">[\s\S]*?<i>([\d,]+)<\/i>/);
    checked++;
    if (badges) { withChip++; assert.ok(chip, `${p}: badges but no chip`); assert.equal(Number(chip[1].replace(/,/g, '')), badges, p); }
    else assert.ok(!chip, `${p}: chip without badges`);
  }
  assert.ok(checked >= 3 && withChip >= 1, `checked ${checked}, with chip ${withChip}`);
});
