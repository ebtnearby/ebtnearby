import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { OUT_STATISTICS, TERMS, fingerprintRows, parseFingerprints, sameFingerprint, statesToPull } from '../lib/fingerprint.mjs';
import { guardStates, saveChanges, windowMoved } from '../lib/snapshot.mjs';

const row = (id, o = {}) => ({
  Record_ID: id, Store_Name: `Dollar General ${id % 9000}`, Store_Street_Address: '1241 Panola Rd', Additonal_Address: 'Ste G',
  City: 'Stone Mountain', State: 'GA', Zip_Code: '30088', Zip4: '3257', County: 'DEKALB', Store_Type: 'Supermarket',
  Latitude: 33.757172, Longitude: -84.166039, Incentive_Program: null, Grantee_Name: null, ObjectId: id, ...o,
});
const base = () => [row(1696714), row(1696715, { Store_Name: 'Welcome Foods 0' }), row(1700001, { Store_Type: 'Grocery Store' })];
const fp = (rows) => fingerprintRows(rows);
const edit = (i, o) => { const r = base(); r[i] = { ...r[i], ...o }; return r; };

test('fingerprint is stable and ignores row order and ObjectId', () => {
  const a = base();
  assert.ok(sameFingerprint(fp(a), fp([...a].reverse())));
  assert.ok(sameFingerprint(fp(a), fp(a.map((r) => ({ ...r, ObjectId: r.ObjectId + 5000 })))));
});

test('fingerprint catches added and removed stores', () => {
  assert.ok(!sameFingerprint(fp(base()), fp([...base(), row(1800000)])));
  assert.ok(!sameFingerprint(fp(base()), fp(base().slice(1))));
  // One store closes and another opens: the count is the same, the ids are not.
  assert.ok(!sameFingerprint(fp(base()), fp([...base().slice(1), row(1800000)])));
});

test('fingerprint catches the edits that matter to the site', () => {
  const before = fp(base());
  const edits = {
    'name, same length (store number)': edit(0, { Store_Name: 'Dollar General 7384' }),
    'name, longer': edit(0, { Store_Name: 'Dollar General Market' }),
    'street number, same length': edit(0, { Store_Street_Address: '1243 Panola Rd' }),
    'suite': edit(0, { Additonal_Address: null }),
    'city': edit(0, { City: 'Lithonia' }),
    'county': edit(0, { County: 'GWINNETT' }),
    'ZIP': edit(0, { Zip_Code: '30087' }),
    'ZIP+4': edit(0, { Zip4: '3275' }),
    'map point, 1e-6 degree': edit(0, { Latitude: 33.757173 }),
    'Supermarket -> Super Store (same length)': edit(0, { Store_Type: 'Super Store' }),
    'incentive added': edit(0, { Incentive_Program: 'GusNIP' }),
    'incentive switch': (() => { const r = edit(0, { Incentive_Program: 'GusNIP' }); return [r, edit(0, { Incentive_Program: 'Waiver' })]; })(),
    'grantee': edit(0, { Grantee_Name: 'Wholesome Wave' }),
  };
  for (const [what, rows] of Object.entries(edits)) {
    if (what === 'incentive switch') assert.ok(!sameFingerprint(fp(rows[0]), fp(rows[1])), what);
    else assert.ok(!sameFingerprint(before, fp(rows)), what);
  }
  // Two stores swapping their names: every row is weighted by its id, so the sum moves.
  const sw = base();
  [sw[0].Store_Name, sw[1].Store_Name] = [sw[1].Store_Name, sw[0].Store_Name];
  assert.ok(!sameFingerprint(before, fp(sw)), 'swap');
});

test('known blind spot: a case-only edit is not seen (the full refresh covers it)', () => {
  assert.ok(sameFingerprint(fp(base()), fp(edit(0, { Store_Name: base()[0].Store_Name.toUpperCase() }))));
});

test('fingerprint matches server rules: trailing spaces and case do not count', () => {
  assert.ok(sameFingerprint(fp(base()), fp(edit(1, { Store_Name: 'Welcome Foods 0   ' }))));
});

test('sums stay exact (under 2^53) for a state far bigger than California', () => {
  const long = 'x'.repeat(120);
  const rows = Array.from({ length: 60000 }, (_, i) => row(2999999 - i, {
    Store_Name: long, Store_Street_Address: long, Additonal_Address: long, City: long, County: long, Grantee_Name: long,
    Incentive_Program: long, Zip_Code: '99999', Latitude: 71.3, Longitude: -179.9,
  }));
  for (const [k, v] of Object.entries(fp(rows))) assert.ok(Math.abs(v) < 2 ** 53, k);
});

test('statistics query lists count plus every term, and the answer parses', () => {
  const s = JSON.parse(OUT_STATISTICS);
  assert.equal(s.length, 1 + Object.keys(TERMS).length);
  assert.equal(s[0].statisticType, 'count');
  const p = parseFingerprints({ features: [{ attributes: { State: 'GA', n: 3, ...Object.fromEntries(Object.keys(TERMS).map((k) => [k, 1])) } }] });
  assert.deepEqual(Object.keys(p), ['GA']);
  assert.equal(p.GA.n, 3);
});

test('statesToPull pulls only changed, new or uncached states', () => {
  const a = fp(base()), b = fp(base().slice(1));
  const saved = { GA: a, FL: a, AL: a };
  const cur = { GA: a, FL: b, AL: a, TX: a };
  const r = statesToPull(['GA', 'FL', 'AL', 'TX'], saved, cur, (c) => c !== 'AL');
  assert.deepEqual(r.pull, ['FL', 'AL', 'TX']);
  assert.match(r.reasons.FL, /changed \(n, ids/);
  assert.match(r.reasons.AL, /no cached rows/);
  assert.match(r.reasons.TX, /first fingerprint/);
  assert.deepEqual(statesToPull(['GA'], saved, cur).pull, []);
  assert.deepEqual(statesToPull(['GA', 'FL'], saved, null).pull, ['GA', 'FL']);   // server fingerprints unknown
});

test('per-state guard: 5% and at least 20 stores, only for pulled states', () => {
  assert.throws(() => guardStates({ GA: 1000 }, { GA: 940 }, ['GA']), /ABORT guard GA/);
  assert.equal(guardStates({ GA: 1000 }, { GA: 960 }, ['GA']).length, 1);
  assert.equal(guardStates({ VI: 87 }, { VI: 80 }, ['VI']).length, 1);         // 8% but only 7 stores
  assert.throws(() => guardStates({ VI: 87 }, { VI: 60 }, ['VI']), /ABORT/);
  assert.deepEqual(guardStates({ GA: 1000 }, { GA: 10 }, []), []);             // not pulled: not judged here
  assert.deepEqual(guardStates({}, { GA: 10 }, ['GA']), []);                   // first pull
});

test('windowMoved is true only when an entry leaves or joins the 30-day lists', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ebt-'));
  saveChanges(dir, '2026-12-01', [{ id: 1, n: 'A', st: 'GA' }], []);
  assert.equal(windowMoved(dir, '2026-12-10', '2026-12-20'), false);
  assert.equal(windowMoved(dir, '2026-12-20', '2027-01-05'), true);   // 2026-12-01 is now older than 30 days
  assert.equal(windowMoved(dir, null, '2026-12-20'), true);
  assert.equal(windowMoved(dir, '2026-12-20', '2026-12-20'), false);
  fs.rmSync(dir, { recursive: true });
});
