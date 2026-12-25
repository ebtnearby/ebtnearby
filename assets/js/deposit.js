// EBT deposit dates page (/<state>/deposit-dates/): the "Find my day" picker and the month calendar.
// Loaded only on those pages, as a module. The date math and the calendar markup are plain exported functions:
// the build (scripts/lib/deposit.mjs) imports them to draw the static calendar, and scripts/tests/deposit.test.mjs
// tests them, so the page and the tests share one copy.
// Privacy: the digit or letter a visitor taps stays in this page's memory. Nothing is stored, nothing is put in
// the address, and the GA4 event `deposit_pick` carries only the kind of key (digit, letter...): never the
// digit, letter or month, and never the day or how far away it is (with the date that would give the digit away) (the picker sits in [data-private], which ga.js leaves out of ui_click).

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const ordinal = (n) => {
  const t = n % 100, o = n % 10;
  return `${n}${t >= 11 && t <= 13 ? 'th' : o === 1 ? 'st' : o === 2 ? 'nd' : o === 3 ? 'rd' : 'th'}`;
};
export const daysIn = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
export const monthName = (m) => MONTHS[m];

/**
 * The next deposit on calendar day `day`, counting today: { y, m (0 to 11), d, weekday, today, days }.
 * A month too short for the day is skipped (no state's day is past the 28th today, but the math never invents a
 * date). `today` is { y, m, d } in the visitor's own calendar.
 */
export function nextDeposit(day, today) {
  let { y, m } = today;
  if (today.d > day) m++;
  for (let i = 0; i < 24; i++, m++) {
    if (m > 11) { m -= 12; y++; }
    if (day <= daysIn(y, m)) {
      const at = Date.UTC(y, m, day), from = Date.UTC(today.y, today.m, today.d);
      return { y, m, d: day, weekday: WEEKDAYS[new Date(at).getUTCDay()], today: at === from, days: Math.round((at - from) / 864e5) };
    }
  }
  return null;
}

/**
 * Where a state's deposit window stands today: { open, next }. `open` when today is one of the window's days
 * (first to last, counting both); `next` is the next first day of the window after today.
 */
export function windowStatus(first, last, today) {
  const open = today.d >= first && today.d <= last;
  // While open, the next round is next month's (today.d + 1 is past `first`, so nextDeposit moves on a month).
  return { open, next: nextDeposit(first, open ? { ...today, d: today.d + 1 } : today) };
}

/** Whole days, hours, minutes and seconds in `ms` (never negative). */
export function parts(ms) {
  const t = Math.max(0, Math.floor(ms / 1000));
  return { d: Math.floor(t / 86400), h: Math.floor(t / 3600) % 24, m: Math.floor(t / 60) % 60, s: t % 60 };
}

/** Short words for a time left: "3 days 4 hr", "5 hr 12 min", "12 min", "under a minute". */
export function shortLeft(ms) {
  const p = parts(ms);
  if (p.d) return `${p.d} ${p.d === 1 ? 'day' : 'days'}${p.h ? ` ${p.h} hr` : ''}`;
  if (p.h) return `${p.h} hr ${p.m} min`;
  return p.m ? `${p.m} min` : 'under a minute';
}

/** Local midnight that starts the deposit day { y, m, d } (the visitor's own clock). */
export const startOf = (n) => new Date(n.y, n.m, n.d).getTime();

/**
 * A monthly all-day calendar reminder (.ics) for deposit day `day`, starting with the next one `n` ({ y, m, d }).
 * Made on the phone; nothing is sent. `now` is a Date (for DTSTAMP), `uid` any unique string.
 */
// RFC 5545: lines over 75 characters continue on the next line after a space.
const fold = (l) => { const out = []; for (let i = 0; i < l.length; i += 74) out.push((i ? ' ' : '') + l.slice(i, i + 74)); return out.join('\r\n'); };
export function reminderIcs({ day, n, name, url, now, uid }) {
  const p2 = (x) => String(x).padStart(2, '0');
  const stamp = `${now.getUTCFullYear()}${p2(now.getUTCMonth() + 1)}${p2(now.getUTCDate())}T${p2(now.getUTCHours())}${p2(now.getUTCMinutes())}${p2(now.getUTCSeconds())}Z`;
  const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/[;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//EBTNearby//SNAP deposit reminder//EN', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:${uid}@ebtnearby.com`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${n.y}${p2(n.m + 1)}${p2(n.d)}`, `RRULE:FREQ=MONTHLY;BYMONTHDAY=${day}`,
    'SUMMARY:SNAP benefits load: find stores at EBTNearby.com', 'TRANSP:TRANSPARENT',
    `DESCRIPTION:${esc(`Your ${name} SNAP benefits are due today (the ${ordinal(day)} of the month). If they are not there, check with the number on the back of your card. Stores that take EBT: ${url}`)}`,
    `URL:${url}`, 'END:VEVENT', 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}

/** "Monday, January 5, 2027" */
export const longDate = (n) => `${n.weekday}, ${MONTHS[n.m]} ${n.d}, ${n.y}`;

/** The key a visitor's picks make, as in the page's map: '7', '07', 'Q', 'March:A-K'. */
export function keyOf(kind, picks) {
  if (kind === 'digits2') return picks[0] != null && picks[1] != null ? `${picks[0]}${picks[1]}` : null;
  if (kind === 'month-half') return picks[0] != null && picks[1] != null ? `${picks[0]}:${picks[1]}` : null;
  return picks[0] ?? null;
}

const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * The month calendar: a 7-column table, deposit days marked with who gets them (`labels`: day -> short label,
 * '' for no label), `mine` the visitor's own day after a pick. Weeks start on Sunday.
 */
export function calendarHtml(y, m, labels, mine = 0) {
  const first = new Date(Date.UTC(y, m, 1)).getUTCDay(), n = daysIn(y, m);
  const head = WEEKDAYS.map((w) => `<th scope="col"><abbr title="${w}">${w.slice(0, 3)}</abbr></th>`).join('');
  const cells = [];
  for (let i = 0; i < first; i++) cells.push('<td class="dc-x"></td>');
  for (let d = 1; d <= n; d++) {
    const dep = Object.prototype.hasOwnProperty.call(labels, d);
    const cls = [dep ? 'dc-dep' : '', d === mine ? 'dc-mine' : ''].filter(Boolean).join(' ');
    const note = dep ? `<span class="dc-l">${escHtml(labels[d])}</span><span class="vh">${d === mine ? ', your day' : ', deposit day'}</span>` : '';
    cells.push(`<td${cls ? ` class="${cls}"` : ''}><span class="dc-d">${d}</span>${note}</td>`);
  }
  while (cells.length % 7) cells.push('<td class="dc-x"></td>');
  const rows = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(`<tr>${cells.slice(i, i + 7).join('')}</tr>`);
  return `<table class="dcal"><caption class="vh">${MONTHS[m]} ${y}</caption><thead><tr>${head}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

// ------------------------------------------------------------------ the page (browser only)
if (typeof document !== 'undefined') {
  const data = JSON.parse(document.getElementById('dep-data')?.textContent || 'null');
  const card = document.getElementById('dep-find');
  if (data && card) {
    const track = (name, params) => { try { if (typeof window.track === 'function') window.track(name, params); } catch { /* never break the page */ } };
    const out = card.querySelector('.dp-say');
    const now = () => { const t = new Date(); return { y: t.getFullYear(), m: t.getMonth(), d: t.getDate() }; };
    const picks = [];
    let mine = 0;

    // Calendar for the visitor's current month (the static one is the build month).
    const cal = document.getElementById('dep-cal');
    const calHead = document.getElementById('dep-cal-title');
    const drawCal = () => {
      if (!cal) return;
      const t = now();
      cal.innerHTML = calendarHtml(t.y, t.m, data.labels, mine);
      if (calHead) calHead.textContent = `${MONTHS[t.m]} ${t.y} at a glance`;
    };

    // Countdowns (owner 2026-12-24: "ebt deposit dates timers, that show them when payment bout to hit"; "dont
    // increase those card size"). Both sit in the answer box, outside its aria-live part, so a screen reader is not
    // read every tick: before a pick, the state's window line in place of the hint; after a pick (single-day states
    // at once), a compact days/hours/min/sec row counting to the start of the day on the visitor's own clock.
    const box = card.querySelector('.dp-out');
    const win = document.createElement('p');
    win.className = 'dp-win';
    win.setAttribute('aria-hidden', 'true');
    const cd = document.createElement('div');
    cd.className = 'dp-cd';
    cd.setAttribute('aria-hidden', 'true');
    cd.hidden = true;
    // Monthly calendar reminder (owner guide v9: "the comeback engine"): an .ics file made on the phone, nothing sent.
    const rem = document.createElement('button');
    rem.type = 'button';
    rem.className = 'dp-remind';
    rem.hidden = true;
    rem.textContent = 'Add a monthly reminder to my calendar';
    box.append(win, cd, rem);
    rem.addEventListener('click', () => {
      if (!myDay) return;
      const n = nextDeposit(myDay, now());
      const ics = reminderIcs({ day: myDay, n, name: data.name, url: data.url, now: new Date(), uid: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}` });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
      a.download = 'snap-benefits-day.ics';
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      track('deposit_reminder', {});
    });
    card.querySelector('.dp-hint')?.remove();
    let target = 0, myDay = 0;
    const UNITS = [['d', 'days', 'day'], ['h', 'hrs', 'hr'], ['m', 'min', 'min'], ['s', 'sec', 'sec']];
    const drawTimer = () => {
      win.hidden = !!myDay || data.key === 'single';
      rem.hidden = !myDay;
      if (!myDay) { cd.hidden = true; target = 0; return; }
      const n = nextDeposit(myDay, now());
      cd.hidden = false;
      if (n.today) {
        cd.className = 'dp-cd dp-cd-today';
        cd.innerHTML = '<p class="dp-cd-big">Today is your day</p>';
        target = 0;
        return;
      }
      target = startOf(n);
      cd.className = `dp-cd${target - Date.now() < 864e5 ? ' dp-cd-soon' : ''}`;
      cd.innerHTML = `<p class="dp-cd-kick">${target - Date.now() < 864e5 ? 'Almost here' : 'Counting down'}</p><div class="dp-cd-row">${UNITS.map(([u]) => `<span><b data-u="${u}">0</b><small data-l="${u}"></small></span>`).join('')}</div>`;
      tick();
    };
    const winText = () => {
      const w = windowStatus(data.first, data.last, now());
      const span = data.first === data.last ? `the ${ordinal(data.first)}` : `the ${ordinal(data.first)} to ${ordinal(data.last)}`;
      if (w.open) return `${data.name} deposits are going out now (${span}).`;
      return `Next ${data.name} deposits start in ${shortLeft(startOf(w.next) - Date.now())}.`;
    };
    const tick = () => {
      const w = winText();
      if (win.textContent !== w) win.textContent = w;
      if (!myDay) return;
      if (!target) { if (!nextDeposit(myDay, now()).today) drawTimer(); return; }
      const left = target - Date.now();
      if (left <= 0) { drawTimer(); return; }
      const p = parts(left);
      for (const [u, many, one] of UNITS) {
        const b = cd.querySelector(`[data-u="${u}"]`), l = cd.querySelector(`[data-l="${u}"]`);
        if (!b) continue;
        const v = u === 'd' ? String(p.d) : String(p[u]).padStart(2, '0');
        if (b.textContent !== v) b.textContent = v;
        const lw = p[u] === 1 ? one : many;
        if (l.textContent !== lw) l.textContent = lw;
      }
      if (left < 864e5 && !cd.classList.contains('dp-cd-soon')) drawTimer();
    };
    setInterval(tick, 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });

    const say = (day) => {
      const n = nextDeposit(day, now());
      const when = n.today ? `Today, ${longDate(n)}` : longDate(n);
      out.innerHTML = `<p class="dp-day">Your day: the <b>${ordinal(day)}</b> of every month</p>`
        + `<p class="dp-next">Next deposit: <b>${escHtml(when)}</b>${data.time ? `, ${escHtml(data.time)}` : ''}.</p>`
        + (data.check ? `<p class="dp-check">${escHtml(data.check)}</p>` : '')
        + (data.old ? '<p class="dp-check">This is from USDA\'s 2021 list. Check the date on your approval notice.</p>' : '');
      myDay = day;
      drawTimer();
      return n;
    };

    if (data.key === 'single') {
      say(data.single);
      card.querySelector('.dp-nojs')?.remove();
    } else {
      card.querySelectorAll('.dp-row').forEach((row) => { row.hidden = false; });
      card.querySelector('.dp-nojs')?.remove();
      card.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-v]');
        if (!b || !card.contains(b)) return;
        const row = b.closest('.dp-row'), i = Number(row.dataset.step || 0);
        row.querySelectorAll('button[data-v]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        picks[i] = b.dataset.v;
        const k = keyOf(data.key, picks);
        if (k == null) { myDay = 0; drawTimer(); out.innerHTML = `<p>${escHtml(data.more)}</p>`; return; }
        const day = data.map[k];
        if (!day) { myDay = 0; drawTimer(); out.innerHTML = '<p>That one is not in the official table. Check your approval notice or call the number on the back of your card.</p>'; return; }
        mine = day;
        say(day);
        drawCal();
        track('deposit_pick', { key_kind: data.key });
      });
    }
    drawCal();
    tick();
  }
}
