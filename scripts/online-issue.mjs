// Opens a GitHub Issue from .cache/online-report.json after a run that read USDA's online retailer pages
// (lib/online.mjs). Owner 2026-12-24: GitHub emails new issues to watchers (Watch > All Activity), so this is the
// "site updated" email with no password. Nothing is opened when the lists did not change and nothing failed.
//   "Online stores update <date>"        some state lists changed (or the first check)
//   "Online stores check problem <date>" a page failed or its layout changed (last month's list kept)
// Needs GH_TOKEN with issues: write (the workflow's token). Never fails the run.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { CACHE } from './lib/config.mjs';
import { reportMarkdown } from './lib/online.mjs';

const f = path.join(CACHE, 'online-report.json');
if (!fs.existsSync(f)) { console.log('online stores: not checked this run'); process.exit(0); }
const r = JSON.parse(fs.readFileSync(f, 'utf8'));
const titles = [];
if (r.first || r.changed.length) titles.push(`Online stores update ${r.date}`);
if (r.errors.length) titles.push(`Online stores check problem ${r.date}`);
if (!titles.length) { console.log('online stores: no change, no issue'); process.exit(0); }
const body = reportMarkdown(r);
if (process.argv.includes('--dry-run')) { console.log(titles.join(' + ')); console.log(body); process.exit(0); }
try {
  execFileSync('gh', ['issue', 'create', '--title', titles.join(' and '), '--body', body], { stdio: 'inherit' });
} catch (e) { console.log(`::warning::could not open the online stores issue: ${e.message}`); }
