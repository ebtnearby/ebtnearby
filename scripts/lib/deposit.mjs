// "When does EBT reload in <State>?" pages: /<state>/deposit-dates/ and the hub /ebt-deposit-dates/.
// Data and its rules: deposit-data.mjs (official state pages only). The picker and the calendar run in
// assets/js/deposit.js, which this file also imports for the date math and the static calendar.
import { SITE, STATE_BY_CODE } from './config.mjs';
import { breadcrumbSchema, breadcrumbs, esc, num } from './html.mjs';
import { DEPOSIT, DEPOSIT_CHECKED } from './deposit-data.mjs';
import { calendarHtml, monthName, ordinal } from '../../assets/js/deposit.js';

export const DEPOSIT_SLUG = 'deposit-dates';
export const DEPOSIT_HUB = '/ebt-deposit-dates/';
export const depositUrl = (state) => `/${state.slug}/${DEPOSIT_SLUG}/`;
export const hasDeposit = (code) => Object.hasOwn(DEPOSIT, code);

const MONTHS = Array.from({ length: 12 }, (_, i) => monthName(i));
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];

// Neighbors for "Other states" (land borders; Alaska and Hawaii get the nearest by travel).
export const NEAR = {
  AL: 'FL GA MS TN', AK: 'WA OR HI', AZ: 'CA NV UT CO NM', AR: 'LA MS MO OK TN TX', CA: 'AZ NV OR', CO: 'AZ KS NE NM OK UT WY',
  CT: 'MA NY RI', DE: 'MD NJ PA', DC: 'MD VA', FL: 'AL GA', GA: 'AL FL NC SC TN', HI: 'CA AK', ID: 'MT NV OR UT WA WY',
  IL: 'IN IA KY MO WI', IN: 'IL KY MI OH', IA: 'IL MN MO NE SD WI', KS: 'CO MO NE OK', KY: 'IL IN MO OH TN VA WV', LA: 'AR MS TX',
  ME: 'NH', MD: 'DE PA VA WV DC', MA: 'CT NH NY RI VT', MI: 'IN OH WI', MN: 'IA ND SD WI', MS: 'AL AR LA TN',
  MO: 'AR IL IA KS KY NE OK TN', MT: 'ID ND SD WY', NE: 'CO IA KS MO SD WY', NV: 'AZ CA ID OR UT', NH: 'ME MA VT',
  NJ: 'DE NY PA', NM: 'AZ CO OK TX UT', NY: 'CT MA NJ PA VT', NC: 'GA SC TN VA', ND: 'MN MT SD', OH: 'IN KY MI PA WV',
  OK: 'AR CO KS MO NM TX', OR: 'CA ID NV WA', PA: 'DE MD NJ NY OH WV', RI: 'CT MA', SC: 'GA NC', SD: 'IA MN MT NE ND WY',
  TN: 'AL AR GA KY MS MO NC VA', TX: 'AR LA NM OK', UT: 'AZ CO ID NV NM WY', VT: 'MA NH NY', VA: 'KY MD NC TN WV DC',
  WA: 'ID OR', WV: 'KY MD OH PA VA', WI: 'IL IA MI MN', WY: 'CO ID MT NE SD UT',
};

/** Expanded data for one state: the key -> day map, table rows and calendar labels. Throws on a bad entry. */
export function depositModel(code) {
  const d = DEPOSIT[code];
  const map = {}, rows = [], labels = {};
  for (const [keys, day] of d.groups) {
    if (!Number.isInteger(day) || day < 1 || day > 28) throw new Error(`deposit ${code}: day ${day} out of range`);
    const list = expandKeys(d.key, keys);
    for (const k of list) {
      if (map[k]) throw new Error(`deposit ${code}: ${k} listed twice`);
      map[k] = day;
    }
    rows.push({ keys, day, label: rowLabel(d.key, keys) });
  }
  for (const k of allKeys(d.key)) if (!map[k]) throw new Error(`deposit ${code}: no day for ${k}`);
  rows.sort((a, b) => a.day - b.day);
  const byDay = new Map();
  for (const r of rows) (byDay.get(r.day) || byDay.set(r.day, []).get(r.day)).push(r.keys);
  for (const [day, list] of byDay) {
    const s = calLabel(d.key, list);
    labels[day] = s.length <= 9 ? s : '';
  }
  const days = [...byDay.keys()].sort((a, b) => a - b);
  return { ...d, code, map, rows, labels, days, first: days[0], last: days[days.length - 1] };
}

function expandKeys(kind, keys) {
  if (kind === 'single') return ['all'];
  if (kind === 'month-half') return [keys];
  if (kind === 'letter') {
    if (keys.includes(',')) return keys.split(',');
    const [a, b = a] = keys.split('-');
    return LETTERS.slice(LETTERS.indexOf(a), LETTERS.indexOf(b) + 1);
  }
  if (/^\d+-\d+$/.test(keys)) {
    const [a, b] = keys.split('-').map(Number), w = keys.split('-')[0].length;
    return Array.from({ length: b - a + 1 }, (_, i) => String(a + i).padStart(w, '0'));
  }
  return keys.split(',');
}
function allKeys(kind) {
  if (kind === 'single') return ['all'];
  if (kind === 'digit') return DIGITS;
  if (kind === 'digits2') return Array.from({ length: 100 }, (_, i) => String(i).padStart(2, '0'));
  if (kind === 'letter') return LETTERS;
  return MONTHS.flatMap((m) => [`${m}:A-K`, `${m}:L-Z`]);
}
const orList = (a) => (a.length === 1 ? a[0] : `${a.slice(0, -1).join(', ')} or ${a[a.length - 1]}`);
function rowLabel(kind, keys) {
  if (kind === 'single') return 'Everyone';
  if (kind === 'month-half') { const [m, h] = keys.split(':'); return `Born in <b>${esc(m)}</b>, last name <b>${esc(h.replace('-', ' to '))}</b>`; }
  if (kind === 'letter') {
    const l = expandKeys(kind, keys);
    return `Last name starts with <b>${esc(l.length <= 2 || keys.includes(',') ? orList(l) : `${l[0]} to ${l[l.length - 1]}`)}</b>`;
  }
  if (/^\d+-\d+$/.test(keys)) return `Ends in <b>${esc(keys.replace('-', ' to '))}</b>`;
  return `Ends in <b>${esc(orList(keys.split(',')))}</b>`;
}
function calLabel(kind, list) {
  if (kind === 'single') return 'All';
  if (kind === 'month-half') {
    const months = [...new Set(list.map((k) => k.split(':')[0].slice(0, 3)))];
    return list.length === 2 && months.length === 1 ? months[0] : list.map((k) => `${k.slice(0, 3)} ${k.split(':')[1]}`).join(', ');
  }
  return list.map((k) => k).join(', ');
}

// ------------------------------------------------------------------ wording
const range = (m) => (m.first === m.last ? `On the <b>${ordinal(m.first)}</b> of every month` : `Between the <b>${ordinal(m.first)} and ${ordinal(m.last)}</b> of every month`);
const phoneText = (m) => m.phone.map(([label, n]) => `${esc(label)}: <a href="tel:${esc(n.replace(/[^\d+]/g, ''))}">${esc(n)}</a>`).join('; ');
const siteText = (m) => m.site.map(([name, url]) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(name)}</a>`).join(' or ');
const weekendText = (m) => m.weekend
  ? esc(m.weekend)
  : `The official page we used does not say what happens when your day falls on a weekend or holiday. The days above are calendar days. If your benefits are not there, check with the number on the back of your card.`;

/** The lock note under the lead, adapted to what the picker asks for. */
function lockNote(m) {
  if (m.key === 'single') return '<strong>Nothing to type or tap.</strong> We never ask for your card number, PIN, case number or Social Security number.';
  const what = { digit: 'digit', digits2: 'pair of digits', letter: 'letter', 'month-half': 'month and letter group' }[m.key];
  const ssn = /Social Security/.test(m.rule);
  const never = ssn ? 'your card number, PIN or full Social Security number' : /case number|ID|EDG/.test(m.rule) ? 'your card number, PIN or full case or ID number' : 'your card number, PIN or name';
  const only = m.key === 'letter' ? 'only the first letter, on your screen' : m.key === 'month-half' ? 'only a month and a letter group, on your screen' : m.key === 'digits2' ? (m.pair ? 'only two digits, on your screen' : 'only the last two digits, on your screen') : /8th digit/.test(m.rule) ? 'only one digit, on your screen' : 'only the last digit, on your screen';
  return `<strong>Tap a ${what} below. Nothing is saved or sent.</strong> We never ask for ${never}, ${only}.`;
}
const LOCK = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M6 11h12v10H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3"/></svg>';

/** The "Find my day" card: rows of buttons (hidden until deposit.js runs), a live result line. */
function pickerHtml(m) {
  const btn = (v, label, aria) => `<button type="button" data-v="${esc(v)}" aria-pressed="false"${aria ? ` aria-label="${esc(aria)}"` : ''}>${esc(label)}</button>`;
  const row = (step, label, buttons, cls = '') => `<div class="dp-row${cls}" data-step="${step}" role="group" aria-label="${esc(label)}" hidden><p class="dp-ask">${esc(label)}</p><div class="dp-btns">${buttons.join('')}</div></div>`;
  let rows = '';
  if (m.key === 'digit') rows = row(0, `${m.ask}:`, DIGITS.map((d) => btn(d, d)));
  // `pair` names the two digits when they are not the last two (Florida: the 9th, then the 8th, of the case number).
  const [p1, p2] = m.pair || ['Second to last digit', 'Last digit'];
  if (m.key === 'digits2') rows = row(0, `${p1}:`, DIGITS.map((d) => btn(d, d, `${p1} ${d}`))) + row(1, `${p2}:`, DIGITS.map((d) => btn(d, d, `${p2} ${d}`)));
  if (m.key === 'letter') rows = row(0, `${m.ask}:`, LETTERS.map((l) => btn(l, l)), ' dp-letters');
  if (m.key === 'month-half') rows = row(0, 'Your birth month:', MONTHS.map((mo) => btn(mo, mo.slice(0, 3), mo)), ' dp-months') + row(1, 'First letter of your last name:', [btn('A-K', 'A to K'), btn('L-Z', 'L to Z')], ' dp-halves');
  const head = m.key === 'single' ? '<p class="dp-ask">Everyone in the state gets benefits on the same day.</p>' : (m.key === 'digits2' || m.key === 'month-half' ? `<p class="dp-ask">${esc(m.ask)}:</p>` : '');
  const nojs = m.key === 'single'
    ? `<p class="dp-nojs">Your day: the <b>${ordinal(m.first)}</b> of every month.</p>`
    : '<p class="dp-nojs">Find your day in the full schedule below.</p>';
  return `<section id="dep-find" class="dp-card" data-private aria-labelledby="dp-title"><h2 id="dp-title" class="dp-kick">Find my day</h2>${head}${rows}`
    + `<div class="dp-out"><div class="dp-say" aria-live="polite">${nojs}${m.key === 'single' ? '' : '<p class="dp-hint">Pick to see your day and the date of your next deposit.</p>'}</div></div></section>`;
}

/** Inline data for deposit.js: the key map, calendar labels and the words it needs. */
function pageData(m, name, url) {
  const more = { digits2: 'Now pick the other digit.', 'month-half': 'Now pick the other one.' }[m.key] || '';
  const check = m.notes?.find((n) => /check your notice/i.test(n)) ? 'If your case is older, your date may differ. Check your notice.' : '';
  return JSON.stringify({ key: m.key, map: m.map, labels: m.labels, time: m.time || '', single: m.key === 'single' ? m.first : 0, more, check, first: m.first, last: m.last, name, url, old: !!m.usda2021 }).replace(/</g, '\\u003c');
}

/** One state's page. `state` is the model's state (name, slug, url, stores); `built` the codes with a page. */
export function depositPage(state, built, today) {
  const m = depositModel(state.code);
  const name = state.name;
  const crumbs = [['Home', '/'], [name, state.url], ['Deposit dates', depositUrl(state)]];
  const [y, mo] = today.split('-').map(Number);
  const lead = `${m.usda2021 ? "USDA's 2021 list: " : ''}${range(m)}${m.time ? `, ${esc(m.time)}` : ''}. ${m.key === 'single' ? 'Everyone gets benefits on the same day' : `Your day depends on ${esc(m.rule)}, and it stays the same every month`}.`;
  const src = [m.source, ...(m.also || [])].map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a>`).join('; ');
  const notes = (m.notes || []).map((n) => `<p class="dp-note">${esc(n)}</p>`).join('');
  // Owner 2026-12-24: schedules from USDA's 2021 national list must say so where people read them.
  const old = m.usda2021 ? `<p class="dp-old"><b>This schedule is from 2021.</b> ${esc(name)} does not publish its schedule on a state page we can check, so these days come from USDA's national list, last updated November 4, 2021. States can change their days. Check the date on your approval notice or call the number on the back of your EBT card.</p>` : '';
  const table = `<table class="dtab"><thead><tr><th scope="col">${esc(m.key === 'single' ? 'Who' : m.ask)}</th><th scope="col">Day</th></tr></thead><tbody>${m.rows
    .map((r) => `<tr><td>${r.label}</td><td>${ordinal(r.day)}</td></tr>`).join('')}</tbody></table>`;
  const legend = `<p class="dc-legend"><span class="dc-k dc-k-dep"></span>Deposit days (${m.first === m.last ? `the ${ordinal(m.first)}` : `${ordinal(m.first)} to ${ordinal(m.last)}`})${m.key === 'single' ? '' : '<span class="dc-k dc-k-mine"></span>Your day'}</p>`;
  const call = m.phone.length ? ` Then call ${phoneText(m)}.` : ' Then contact your local SNAP office.';
  const balance = m.site.length ? `the phone number on the back of your card or ${siteText(m)}, an official EBT site named by the state` : 'the phone number on the back of your card';
  const faqs = [
    ['My benefits did not show up on my day. What now?',
      `${m.time ? `Benefits are added ${esc(m.time)} on your day. ` : ''}If nothing is there, check your balance with the number on the back of your card.${call} Your approval notice also lists your date.`],
    ['Does the date change on weekends or holidays?', weekendText(m)],
    ['Where can I spend it near me?',
      `${num(state.stores.length)} ${esc(name)} stores take EBT. <a href="${esc(state.url)}">Pick your county or search a ZIP code</a>, and we will list them with directions.`],
    ['Can this site check my balance?',
      `No. EBTNearby never asks for your card number, PIN or balance. Use ${balance}.`],
  ];
  const faq = `<section class="faq flat dep-faq"><h2>Good to know</h2><div class="acc">${faqs
    .map(([q, a], i) => `<details${i === 0 ? ' open' : ''}><summary>${esc(q)}</summary><p>${a}</p></details>`).join('')}</div></section>`;
  const others = (NEAR[state.code] || '').split(' ').filter((c) => c && built.has(c)).map((c) => STATE_BY_CODE.get(c));
  const aside = `<section class="side dep-others"><h2>Other states</h2><p class="note">Every state sets its own days.</p>${others.length
    ? `<ul class="prows">${others.map((s) => `<li><a href="/${s.slug}/${DEPOSIT_SLUG}/"><span>${esc(s.name)}</span><b aria-hidden="true">&rarr;</b></a></li>`).join('')}</ul>` : ''}`
    + `<p><a class="pill-dark" href="${DEPOSIT_HUB}">All states</a></p></section>`;
  const main = `<div class="dep-grid">
<section class="dep-sched"><h2>The full schedule</h2>${old}${table}${notes}
<p class="source">Source: ${src}. ${m.usda2021 ? 'Copied from the 2021 list on December 24, 2026' : `Checked ${esc(fmt(m.checked || DEPOSIT_CHECKED))}`}. Confirm your own date with the number on the back of your card or your approval notice.</p></section>
<section class="dep-cal-sec"><h2 id="dep-cal-title">${monthName(mo - 1)} ${y} at a glance</h2><div id="dep-cal" class="dcal-box">${calendarHtml(y, mo - 1, m.labels)}</div>${legend}</section>
</div>
${faq}
<script type="application/json" id="dep-data">${pageData(m, name, SITE.origin + depositUrl(state))}</script>`;
  return {
    path: depositUrl(state),
    title: `When does EBT reload in ${name}? SNAP deposit dates`,
    description: `${name} SNAP benefits load ${m.first === m.last ? `on the ${ordinal(m.first)}` : `between the ${ordinal(m.first)} and ${ordinal(m.last)}`} of every month${m.key === 'single' ? ' for everyone' : `, by ${m.rule.replace(/^the /, '')}`}. Find your day and your next deposit date${m.usda2021 ? ", from USDA's 2021 schedule list: check your notice." : ", from the state's official schedule."}`,
    hero: {
      crumbs, h1: `When does EBT reload in ${esc(name)}?`, sub: lead,
      extra: `<p class="dp-lock">${LOCK}<span>${lockNote(m)}</span></p>`,
      tiles: pickerHtml(m),
    },
    main, aside, js: 'deposit',
    schema: [breadcrumbSchema(crumbs), faqSchema(faqs)],
  };
}

const fmt = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const strip = (h) => h.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
function faqSchema(items) {
  return { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: items.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: strip(a) } })) };
}

/** The hub: every state with a page, its window and what decides the day; the others say to ask the state. */
export function depositIndex(states) {
  const crumbs = [['Home', '/'], ['EBT deposit dates', DEPOSIT_HUB]];
  const withPage = states.filter((s) => hasDeposit(s.code));
  const without = states.filter((s) => !hasDeposit(s.code));
  const rows = withPage.map((s) => {
    const m = depositModel(s.code);
    const when = m.first === m.last ? `the ${ordinal(m.first)}` : `${ordinal(m.first)} to ${ordinal(m.last)}`;
    return `<li><a href="${depositUrl(s)}"><span>${esc(s.name)}</span><b>${when}</b></a><small>${m.key === 'single' ? 'Same day for everyone' : `By ${esc(m.rule.replace(/^the /, ''))}`}${m.usda2021 ? ' (2021 list, check your notice)' : ''}</small></li>`;
  }).join('');
  const main = `${breadcrumbs(crumbs)}
<h1>When does EBT reload? SNAP deposit dates by state</h1>
<p class="lead">Each state loads SNAP benefits on its own days. Pick your state to find your day and your next deposit date, taken from the state agency's own page. Where a state has no such page, we use USDA's national list from 2021 and say so on that state's page.</p>
<ul class="dep-hub">${rows}</ul>
${without.length ? `<section><h2>Other states and territories</h2><p class="note dep-mid">We have not found an official page that states the whole schedule for ${esc(without.map((s) => s.name).join(', '))}. Your approval notice lists your date, or call the number on the back of your card.</p></section>` : ''}
<p class="source dep-mid">Each state page names its official source and the day we checked it. Schedules change, so confirm your date with the number on the back of your card. ${esc(SITE.disclaimer)}</p>`;
  return {
    path: DEPOSIT_HUB,
    title: 'When does EBT reload? SNAP deposit dates by state',
    description: `SNAP benefit deposit days for ${withPage.length} states, from each state agency's official schedule. Find your day and your next deposit date.`,
    main,
    schema: [breadcrumbSchema(crumbs)],
  };
}
