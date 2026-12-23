import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { diffStores, guardDrop, recentChanges, saveChanges } from '../lib/snapshot.mjs';

test('guard aborts on a drop over 5%', () => {
  assert.throws(() => guardDrop({ GA: 1000 }, { GA: 940 }), /ABORT/);
  assert.match(guardDrop({ GA: 1000 }, { GA: 960 }), /guard: 960/);
  assert.match(guardDrop({ GA: 1000 }, { GA: 1200 }), /guard/);
  assert.match(guardDrop({}, { GA: 5 }), /first pull/);
  // A newly added state does not count against the guard.
  assert.match(guardDrop({ GA: 1000 }, { GA: 990, FL: 3 }), /990 stores vs 1000/);
});

test('diff finds new and removed stores', () => {
  const d = diffStores([{ id: 1 }, { id: 2 }], [{ id: 2 }, { id: 3 }]);
  assert.deepEqual(d.added.map((s) => s.id), [3]);
  assert.deepEqual(d.removed.map((s) => s.id), [1]);
});

test('recent changes cover 30 days and keep the latest event per store', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ebt-'));
  const s = (id) => ({ id, n: `S${id}`, st: 'GA' });
  saveChanges(dir, '2026-10-01', [s(9)], []);              // too old
  saveChanges(dir, '2026-12-01', [s(1)], [s(2)]);
  saveChanges(dir, '2026-12-15', [s(2)], [s(3)]);          // store 2 came back
  const r = recentChanges(dir, '2026-12-22');
  assert.deepEqual(r.added.map((x) => x.id).sort(), [1, 2]);
  assert.deepEqual(r.removed.map((x) => x.id), [3]);
  assert.equal(r.added.find((x) => x.id === 2).seen, '2026-12-15');
  fs.rmSync(dir, { recursive: true });
});
