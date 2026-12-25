// "<State> EBT customer service number" pages: /<state>/ebt-customer-service/ and the hub /ebt-customer-service/.
// Numbers come only from each state agency's own page (helpline-data.mjs). A state with no number we could check
// gets no page (too thin to build); the hub tells people to use the number on the back of the card. CLAUDE.md "EBT help lines".
import { SITE, STATE_BY_CODE } from './config.mjs';
import { breadcrumbSchema, esc, num } from './html.mjs';
import { HELPLINE, HELPLINE_CHECKED } from './helpline-data.mjs';
import { NEAR, depositUrl, hasDeposit } from './deposit.mjs';

export const HELP_SLUG = 'ebt-customer-service';
export const HELP_HUB = '/ebt-customer-service/';
export const helpUrl = (state) => `/${state.slug}/${HELP_SLUG}/`;
export const helpOf = (code) => HELPLINE[code] || null;
export const hasHelp = (code) => !!helpOf(code);

const fmt = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const tel = (n) => `tel:+1${n.replace(/\D/g, '').replace(/^1/, '')}`;
const strip = (h) => h.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
const faqSchema = (items) => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: items.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: strip(a) } })) });
const SAFE = '<p class="hl-safe"><b>Your state will never ask for your PIN by text or email.</b> Fake "EBT support" numbers show up in search ads, texts and social posts, and they steal benefits. Call only the number on the back of your card or the one your state prints. <a href="/ebt-card-safety/">How to protect your card</a></p>';
const USES = `<section class="hl-uses"><h2>What the card line is for</h2><ul class="plain">
<li>Report a lost, stolen or damaged card and freeze it right away, so no one can spend your benefits.</li>
<li>Ask for a replacement card or change your PIN.</li>
<li>Hear your balance and your recent purchases and deposits.</li>
</ul><p class="note">Questions about your case (approval, how much you get, renewals) go to your local SNAP office, not the card line.</p></section>`;

export function helplinePage(state, built) {
  const h = helpOf(state.code);
  const name = state.name;
  const crumbs = [['Home', '/'], [name, state.url], ['EBT customer service', helpUrl(state)]];
  const sub = h
    ? `${esc(name)}'s EBT card line is <a href="${tel(h.phone)}">${esc(h.phone)}</a>, as printed by the state (${esc(h.label)}). Checked ${esc(fmt(h.checked))}.`
    : `We could not confirm ${esc(name)}'s EBT number on an official state page, so we do not print one. The official number is also on the back of your EBT card.`;
  const extra = h
    ? `<p class="hl-call"><a class="hl-num" href="${tel(h.phone)}">${esc(h.phone)}</a>${h.tty ? `<span>TTY <a href="${tel(h.tty)}">${esc(h.tty)}</a></span>` : ''}${h.hours ? `<span>${esc(h.hours)}</span>` : ''}</p>`
    : '<p class="hl-call hl-none"><span>Turn your EBT card over: the customer service number is printed on the back.</span></p>';
  const faqs = [
    ['Is this the same as the number on the back of my card?', h
      ? `It should be. If the number on your card is different, call the one on your card: it is the line for your card. ${esc(name)} printed ${esc(h.phone)} on the page we checked.`
      : 'Yes, use the number on the back of your card. It is the line for your card.'],
    ['When is the line open?', h?.hours
      ? `The state page says ${esc(h.hours)}.`
      : 'The page we used does not say. Card lines are often automated around the clock, with people answering for part of the day.'],
    ['My card was lost or stolen. What do I do?', `Call ${h ? `<a href="${tel(h.phone)}">${esc(h.phone)}</a>` : 'the number on the back of your card'} right away to freeze it, then ask for a new one. Benefits spent before you report it may not be replaced.`],
    ['Can EBTNearby check my balance?', 'No. EBTNearby never asks for your card number, PIN or balance. Use your state\'s card line.'],
  ];
  const links = [
    hasDeposit(state.code) ? `<li><a href="${depositUrl(state)}">When does EBT reload in ${esc(name)}? Deposit dates</a></li>` : '',
    `<li><a href="${esc(state.url)}">${num(state.stores.length)} stores that take EBT in ${esc(name)}</a></li>`,
  ].join('');
  const main = `${SAFE}
${USES}
<ul class="jump">${links}</ul>
${h ? `<p class="source">Source: <a href="${esc(h.source[1])}" target="_blank" rel="noopener">${esc(h.source[0])}</a>, checked ${esc(fmt(h.checked))}. EBTNearby is not the state and cannot help with your card. ${esc(SITE.disclaimer)}</p>` : `<p class="source">We only print numbers we read on the state agency's own page. ${esc(SITE.disclaimer)}</p>`}
<section class="faq flat"><h2>Good to know</h2><div class="acc">${faqs.map(([q, a], i) => `<details${i === 0 ? ' open' : ''}><summary>${esc(q)}</summary><p>${a}</p></details>`).join('')}</div></section>`;
  const others = (NEAR[state.code] || '').split(' ').filter((c) => c && built.has(c)).map((c) => STATE_BY_CODE.get(c));
  const aside = `<section class="side dep-others"><h2>Other states</h2><p class="note">Every state has its own card line.</p>${others.length
    ? `<ul class="prows">${others.map((s) => `<li><a href="${helpUrl(s)}"><span>${esc(s.name)}</span><b aria-hidden="true">&rarr;</b></a></li>`).join('')}</ul>` : ''}<p><a class="pill-dark" href="${HELP_HUB}">All states</a></p></section>`;
  return {
    path: helpUrl(state),
    title: h ? `${name} EBT customer service number: ${h.phone}` : `${name} EBT customer service number`,
    description: h
      ? `${name}'s EBT card customer service number is ${h.phone}, from the state's own page. Call it to report a lost or stolen card, change your PIN or hear your balance.`
      : `Where to find ${name}'s EBT customer service number: the back of your EBT card. What the card line is for and how to spot fake EBT numbers.`,
    hero: { crumbs, h1: `${esc(name)} EBT customer service number`, sub, extra },
    main, aside,
    schema: [breadcrumbSchema(crumbs), faqSchema(faqs)],
  };
}

export function helplineIndex(states) {
  const crumbs = [['Home', '/'], ['EBT customer service', HELP_HUB]];
  const rows = states.map((s) => {
    const h = helpOf(s.code);
    return h ? `<li><a href="${helpUrl(s)}"><span>${esc(s.name)}</span><b>${esc(h.phone)}</b></a></li>` : `<li class="hl-off"><span>${esc(s.name)}</span><small>Use the number on the back of your card</small></li>`;
  }).join('');
  const n = states.filter((s) => helpOf(s.code)).length;
  const main = `${SAFE}
<ul class="dep-hub hl-hub">${rows}</ul>
<p class="source">Each number is from the state agency's own page, checked ${esc(fmt(HELPLINE_CHECKED))}. Where we could not read one, we print none: use the number on the back of your card. ${esc(SITE.disclaimer)}</p>`;
  return {
    path: HELP_HUB,
    title: 'EBT customer service numbers by state',
    description: `The EBT card customer service number for ${n} states and territories, each from the state's own page: report a lost or stolen card, change your PIN or hear your balance.`,
    hero: { crumbs, h1: 'EBT customer service numbers by state', sub: `The card line for each state, from the state agency's own page. Call it to freeze a lost or stolen card, change your PIN or hear your balance.` },
    main,
    schema: [breadcrumbSchema(crumbs)],
  };
}
