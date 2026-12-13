// HTML for each screen. Pure functions of the current state; app.js puts them on the page.

import { icons } from './icons.js';
import {
  activeDiaper, addDays, addMonths, BOTH, canContinue, currentSide, dayKey, diaperButton, diaperEmoji, diaperLabel, durationMs,
  Fmt, gaps, hasDuration, leftNow, otherSide, rightNow, sideLabel, sidesLabel, sinceMs, split, startOfDay, summary,
} from './logic.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

const kicker = 'Charlie’s Journal';

export function tabs(active) {
  const t = (id, label, icon) =>
    `<button class="tab${active === id ? ' on' : ''}" data-act="tab" data-arg="${id}">${icon}<span>${label}</span></button>`;
  return t('today', 'Today', icons.home) + t('calendar', 'Calendar', icons.calendar)
    + t('notes', 'Notes', icons.edit) + t('more', 'More', icons.settings);
}

function header(title, subtitle, kick) {
  return `<header class="hdr">${kick ? `<div class="kicker">${esc(kick)}</div>` : ''}<h1>${esc(title)}</h1>`
    + `${subtitle ? `<div class="sub">${esc(subtitle)}</div>` : ''}</header>`;
}

function summaryRow(s) {
  const feedLabel = s.feeds === 0 ? 'feeds' : 'feeds · ' + Fmt.durShort(s.feedMs);
  const tile = (cls, emoji, value, label) =>
    `<div class="tile ${cls}"><div class="tv"><span class="em">${emoji}</span><b>${value}</b></div><div class="tl">${label}</div></div>`;
  return `<div class="tiles">${tile('t-feed', '🍼', s.feeds, feedLabel)}${tile('t-pee', '💧', s.pees, 'pee')}${tile('t-poop', '💩', s.poops, 'poop')}</div>`
    + (s.leftMs + s.rightMs > 0 ? `<div class="lr">Left ${Fmt.durShort(s.leftMs)}  ·  Right ${Fmt.durShort(s.rightMs)}</div>` : '');
}

function feedRow(f, now, gapMs, fromEnd) {
  const end = f.endMs;
  const times = end == null ? `${Fmt.time(f.startMs)} – now`
    : end > f.startMs ? `${Fmt.time(f.startMs)} – ${Fmt.time(end)}` : Fmt.time(f.startMs);
  const details = [];
  const sides = sidesLabel(f.sides);
  if (sides) details.push(sides);
  const sp = split(f, now);
  if (sp && f.sides.length > 1 && f.sides !== BOTH) details.push(`L ${Fmt.durShort(sp[0])} · R ${Fmt.durShort(sp[1])}`);
  if (gapMs != null && gapMs > 0) details.push(Fmt.durShort(gapMs) + (fromEnd ? ' break' : ' after previous'));
  return `<button class="row" data-act="edit" data-arg="feeds:${esc(f.id)}">`
    + `<span class="dot d-feed">🍼</span><span class="rb">`
    + `<span class="l1">${times}${hasDuration(f) ? `<span class="dur">  ·  ${Fmt.dur(durationMs(f, now))}</span>` : ''}</span>`
    + (details.length ? `<span class="l2">${esc(details.join('  ·  '))}</span>` : '')
    + (f.note.trim() ? `<span class="l3">${esc(f.note)}</span>` : '')
    + `</span></button>`;
}

function diaperRow(d) {
  return `<button class="row" data-act="edit" data-arg="diapers:${esc(d.id)}">`
    + `<span class="dot ${d.poop ? 'd-poop' : 'd-pee'}${d.pee && d.poop ? ' small' : ''}">${diaperEmoji(d)}</span>`
    + `<span class="rb"><span class="l1">${diaperLabel(d)}</span>${d.note.trim() ? `<span class="l2">${esc(d.note)}</span>` : ''}</span>`
    + `<span class="rt">${Fmt.time(d.timeMs)}</span></button>`;
}

function noteRow(n) {
  return `<button class="row" data-act="edit" data-arg="notes:${esc(n.id)}">`
    + `<span class="dot d-note">📝</span><span class="rb"><span class="l1 note">${esc(n.text)}</span></span>`
    + `<span class="rt">${Fmt.time(n.timeMs)}</span></button>`;
}

/** Everything logged on a day, oldest first (or newest first). */
function entriesHtml(c, from, to, newestFirst) {
  const { store, now, fromEnd } = c;
  const feeds = store.feedsBetween(from, to);
  const diapers = store.diapersBetween(from, to);
  const notes = store.notesBetween(from, to);
  const g = gaps(feeds, store.feedBefore(from), fromEnd);
  const items = [
    ...feeds.map((f) => ({ t: f.startMs, html: () => feedRow(f, now, g.get(f.id), fromEnd) })),
    ...diapers.map((d) => ({ t: d.timeMs, html: () => diaperRow(d) })),
    ...notes.map((n) => ({ t: n.timeMs, html: () => noteRow(n) })),
  ].sort((a, b) => a.t - b.t);
  if (newestFirst) items.reverse();
  return { html: items.map((i) => i.html()).join(''), count: items.length, feeds, diapers, notes };
}

function openNotesChip(memos) {
  const open = memos.filter((m) => !m.done);
  if (!open.length) return '';
  const count = open.length === 1 ? '1 open note: ' : `${open.length} open notes: `;
  return `<button class="chip-notes" data-act="tab" data-arg="notes"><span class="em">📌</span>`
    + `<span class="cn">${esc(count + open[0].text.replace(/\n/g, ' '))}</span><span class="chev">›</span></button>`;
}

/** Signed in and online, but the shared journal hasn't answered for a while. */
const stuck = (s) => s.online && !s.error && s.connected === false && Date.now() - (s.since || 0) > 20000;

function statusBanner(store) {
  const s = store.status();
  if (s.error || s.saveError) return `<div class="banner err">${esc(s.error || s.saveError)}</div>`;
  if (!s.online) return '<div class="banner">Offline. Everything you log is kept and syncs when you’re back online.</div>';
  if (stuck(s)) return '<div class="banner err">Can’t reach the shared journal right now, so nothing is syncing. What you log stays on this phone until it can.</div>';
  return '';
}

// ---------- Today ----------

export function today(c) {
  const { store, now } = c;
  const day = startOfDay(now);
  const j = store.journal();
  const age = Fmt.age(j.birthDate, day);
  const e = entriesHtml(c, day, addDays(day, 1), true);
  const s = summary(e.feeds, e.diapers, now);
  return header('Today', Fmt.longDate(day) + (age ? ` · ${age}` : ''), kicker)
    + statusBanner(store)
    + `<div class="pad">${summaryRow(s)}</div>`
    + openNotesChip(store.memos())
    + `<div class="list-head"><span>Latest first</span>`
    + `<button class="tb" data-act="add" data-arg="feeds:${day}">+ Feed</button>`
    + `<button class="tb" data-act="add" data-arg="diapers:${day}">+ Diaper</button>`
    + `<button class="tb" data-act="add" data-arg="notes:${day}">+ Note</button></div>`
    + (e.count ? `<div class="list">${e.html}</div>` : '<p class="empty">Nothing logged yet today. Use the buttons below.</p>');
}

/** The fixed panel at the bottom of Today: feeding timer and diaper buttons. */
export function panel(c) {
  const { store, now, fromEnd } = c;
  const running = store.runningFeed();
  let top;
  if (running) {
    const side = currentSide(running);
    top = `<div class="running"><div class="rcol">`
      + `<div class="rside ${side === 'R' ? 'c-right' : 'c-left'}">${side ? `Feeding · ${sideLabel(side)}` : 'Feeding'}</div>`
      + `<div class="clock" data-live="clock">${Fmt.clock(durationMs(running, now))}</div>`
      + `<div class="rsplit" data-live="split">Left ${Fmt.clock(leftNow(running, now))}  ·  Right ${Fmt.clock(rightNow(running, now))}</div>`
      + `</div><button class="started" data-act="edit" data-arg="feeds:${esc(running.id)}">Started<br>${Fmt.time(running.startMs)} ✎</button></div>`
      + `<div class="btns"><button class="big tonal" data-act="switch">⇄  Switch to ${sideLabel(side ? otherSide(side) : 'L')}</button>`
      + `<button class="big primary" data-act="stop">■  Stop</button></div>`;
  } else {
    const last = store.latestFeed();
    let info;
    if (last) {
      const end = last.endMs;
      const span = end != null && end > last.startMs
        ? `${Fmt.time(last.startMs)}–${Fmt.time(end)} (${Fmt.dur(end - last.startMs)})` : Fmt.time(last.startMs);
      const side = currentSide(last);
      info = `<div class="last"><div class="lcol"><div class="lt">Last feed ${span}</div>`
        + `<div class="ls">${fromEnd ? 'Ended' : 'Started'} ${Fmt.ago(now - sinceMs(last, fromEnd))}</div></div>`
        + (side ? `<div class="lside">ended on ${sideLabel(side)}</div>` : '') + '</div>';
    } else {
      info = '<div class="last"><div class="lt">Start the first feed on the left or right.</div></div>';
    }
    // Within 10 minutes of a stop, starting again continues the same feed.
    const verb = canContinue(last, now) ? 'Continue' : 'Start';
    top = info + '<div class="btns">'
      + `<button class="big feed" data-act="start" data-arg="L"><span class="c-left">▶</span>  ${verb} Left</button>`
      + `<button class="big feed" data-act="start" data-arg="R"><span class="c-right">▶</span>  ${verb} Right</button></div>`;
  }
  // A diaper logged in the last 10 minutes stays selected; another tap changes that diaper.
  const sel = diaperButton(activeDiaper(store.latestDiaper(), now));
  const dbtn = (which, cls, label, word) => `<button class="mid ${cls}${sel === which ? ' sel' : ''}" data-act="diaper" data-arg="${which}">`
    + `${sel === which ? '✓ ' + word : label}</button>`;
  // Saved here but not confirmed by the server for a couple of seconds: the other phone doesn't
  // have it yet. Locking the phone now would hold it back until the app is opened again.
  const s = store.status();
  const waiting = s.unsentSince && now - s.unsentSince > 2000
    ? `<div class="sending">${s.online ? 'Sending to the other phone… keep the app open a moment' : 'Offline: this goes to the other phone once you’re back online'}</div>`
    : '';
  return `<section class="panel">${waiting}${top}<div class="btns three">`
    + dbtn('pee', 'pee', '💧 Pee', 'Pee') + dbtn('poop', 'poop', '💩 Poop', 'Poop') + dbtn('both', 'poop', '💧💩 Both', 'Both')
    + '</div></section>';
}

// ---------- One day (from the calendar) ----------

export function day(c, dayMs) {
  const { store, now } = c;
  const j = store.journal();
  const age = Fmt.age(j.birthDate, dayMs);
  const e = entriesHtml(c, dayMs, addDays(dayMs, 1), false);
  const s = summary(e.feeds, e.diapers, now);
  const isPast = dayMs < startOfDay(now);
  return `<div class="dayhdr"><button class="icon" data-act="day-back" aria-label="Back">${icons.back}</button>`
    + `<div class="dtitle"><div class="dt">${Fmt.longDate(dayMs)}</div>${age ? `<div class="sub">${esc(age)}</div>` : ''}</div>`
    + `<button class="icon" data-act="day-go" data-arg="-1" aria-label="Previous day">${icons.prev}</button>`
    + `<button class="icon" data-act="day-go" data-arg="1" aria-label="Next day"${isPast ? '' : ' disabled'}>${icons.next}</button>`
    + `<button class="icon" data-act="day-share" aria-label="Share this day">${icons.share}</button></div>`
    + `<div class="pad">${summaryRow(s)}</div>`
    + `<div class="addrow"><button class="outline" data-act="add" data-arg="feeds:${dayMs}">+ Feed</button>`
    + `<button class="outline" data-act="add" data-arg="diapers:${dayMs}">+ Diaper</button>`
    + `<button class="outline" data-act="add" data-arg="notes:${dayMs}">+ Note</button></div>`
    + (e.count ? `<div class="list">${e.html}</div>` : '<p class="empty">Nothing logged on this day.</p>');
}

// ---------- Calendar ----------

export function calendar(c, monthMs) {
  const { store, now } = c;
  const first = new Date(monthMs);
  const next = addMonths(monthMs, 1);
  const feeds = store.feedsBetween(monthMs, next);
  const diapers = store.diapersBetween(monthMs, next);
  const byDay = new Map();
  const bucket = (ms) => {
    const k = dayKey(ms);
    if (!byDay.has(k)) byDay.set(k, { feeds: 0, pees: 0, poops: 0 });
    return byDay.get(k);
  };
  feeds.forEach((f) => { bucket(f.startMs).feeds += 1; });
  diapers.forEach((d) => { const b = bucket(d.timeMs); if (d.pee) b.pees += 1; if (d.poop) b.poops += 1; });
  const today = startOfDay(now);
  const birth = store.journal().birthDate || '';
  const offset = (first.getDay() + 6) % 7; // Monday first
  const length = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < offset; i++) cells.push('<span class="cell blank"></span>');
  for (let d = 1; d <= length; d++) {
    const ms = new Date(first.getFullYear(), first.getMonth(), d).getTime();
    const k = dayKey(ms);
    const b = byDay.get(k);
    const cls = ['cell'];
    if (ms === today) cls.push('today');
    else if (b) cls.push('has');
    if (k === birth) cls.push('birth');
    if (ms > today) cls.push('future');
    let lines = '';
    if (b && b.feeds) lines += `<span class="cl">🍼${b.feeds}</span>`;
    else if (k === birth) lines += '<span class="cl">⭐</span>';
    if (b && (b.pees || b.poops)) lines += `<span class="cl">💧${b.pees}</span><span class="cl">💩${b.poops}</span>`;
    cls.push('tap');
    cells.push(`<button class="${cls.join(' ')}" data-act="open-day" data-arg="${ms}"><span class="cd">${d}</span>${lines}</button>`);
  }
  return `<div class="monthhdr"><h1>${Fmt.month(monthMs)}</h1>`
    + `<button class="icon" data-act="month" data-arg="-1" aria-label="Previous month">${icons.prev}</button>`
    + `<button class="icon" data-act="month" data-arg="1" aria-label="Next month">${icons.next}</button></div>`
    + '<div class="wk">' + ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => `<span>${w}</span>`).join('') + '</div>'
    + `<div class="grid">${cells.join('')}</div>`
    + '<p class="hint">Tap a day to see everything logged. 🍼 feeds · 💧 pee · 💩 poop</p>';
}

// ---------- Notes ----------

export function notes(c, showDone) {
  const memos = c.store.memos();
  const open = memos.filter((m) => !m.done);
  const done = memos.filter((m) => m.done).sort((a, b) => (b.doneMs || 0) - (a.doneMs || 0));
  const card = (m) => `<div class="memo${m.done ? ' done' : ''}">`
    + `<button class="box${m.done ? ' on' : ''}" data-act="memo-done" data-arg="${esc(m.id)}" aria-label="${m.done ? 'Mark as not done' : 'Mark as done'}">${m.done ? icons.check : ''}</button>`
    + `<button class="mtext" data-act="memo-edit" data-arg="${esc(m.id)}"><span class="mt">${esc(m.text)}</span>`
    + `<span class="mm">${m.done && m.doneMs ? 'Done ' + Fmt.shortDate(m.doneMs) : 'Added ' + Fmt.shortDate(m.createdMs)}</span></button></div>`;
  return header('Notes', 'For things that aren’t tied to a time, like questions for the nurse or reminders. Notes with a time go on Today.')
    + '<div class="pad"><button class="primary wide" data-act="memo-new">+ New note</button></div>'
    + (open.length ? `<div class="memos">${open.map(card).join('')}</div>`
      : '<p class="empty">Nothing open. Tick a note when it’s done and it moves out of the way.</p>')
    + (done.length ? `<div class="pad"><button class="link" data-act="toggle-done">${showDone ? 'Hide' : 'Show'} done (${done.length})</button></div>`
      + (showDone ? `<div class="memos">${done.map(card).join('')}</div>` : '') : '');
}

// ---------- More ----------

export function more(c) {
  const { store, fromEnd } = c;
  const s = store.status();
  const j = store.journal();
  const standalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  const sync = s.error || s.saveError ? esc(s.error || s.saveError)
    : !s.online ? 'Offline. Changes are kept on this phone and sync when you’re back online.'
      : stuck(s) ? 'Can’t reach the shared journal. If it stays like this while you have internet, something in the Firebase setup is blocking it.'
        : s.connected === false ? 'Connecting…'
          : s.pending ? 'Saving…' : 'Connected and up to date.';
  const radio = (value, title, example) => `<button class="radio${(value === 'end') === fromEnd ? ' on' : ''}" data-act="since" data-arg="${value}">`
    + `<span class="rd"></span><span class="rtx"><span class="rt1">${title}</span><span class="rt2">${example}</span></span></button>`;
  return header('More')
    + `<section class="card"><h2>Sync</h2><p>${store.mode === 'demo' ? 'Demo mode: nothing leaves this phone.' : `Signed in as <b>${esc(store.user?.email)}</b>.`}</p>`
    + `<p class="muted">${sync}</p><button class="outline" data-act="signout">Sign out</button></section>`
    + `<section class="card"><h2>Time since last feed</h2>${radio('end', 'From the end of the feed', 'Fed 12:00–12:30, at 14:00 it says 1h 30m')}`
    + `${radio('start', 'From the start of the feed', 'Fed 12:00–12:30, at 14:00 it says 2h 00m')}`
    + '<p class="muted">Used on Today and between feeds in the day log. This setting is just for this phone.</p></section>'
    + `<section class="card"><h2>Charlie</h2><label class="field"><span>Birth date</span>`
    + `<input type="date" data-change="birth" value="${esc(j.birthDate || '')}"></label>`
    + '<p class="muted">Shows his age on each day, on both phones.</p></section>'
    + (standalone ? '' : '<section class="card"><h2>Add to the Home Screen</h2><p>In Safari, tap the Share button, then <b>Add to Home Screen</b>. Open it from that icon and it works like an app, full screen.</p></section>')
    + `<p class="foot">Charlie’s Journal for iPhone · build ${esc(c.build)}</p>`;
}

// ---------- Sign in ----------

export function signIn(state) {
  return '<div class="signin"><div class="logo">'
    + '<svg viewBox="18 18 72 72" width="72" height="72" aria-hidden="true"><rect x="18" y="18" width="72" height="72" rx="16" fill="#3D2B4F"/>'
    + '<g transform="translate(31.2 31.6) scale(1.9)"><path fill="#F2A6A0" d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></g>'
    + '<g transform="translate(66 30) scale(.55)"><path fill="#FFE7B3" d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></g></svg></div>'
    + '<h1>Charlie’s Journal</h1><p class="muted">Sign in with the email and password you were given. You only need to do this once.</p>'
    + '<form data-form="signin" autocomplete="on">'
    + `<label class="field"><span>Email</span><input type="email" name="email" autocomplete="username" autocapitalize="off" spellcheck="false" required value="${esc(state.email)}"></label>`
    + `<label class="field"><span>Password</span><input type="password" name="password" autocomplete="current-password" required value="${esc(state.password)}"></label>`
    + (state.error ? `<p class="error">${esc(state.error)}</p>` : '')
    + `<button class="primary wide" type="submit"${state.busy ? ' disabled' : ''}>${state.busy ? 'Signing in…' : 'Sign in'}</button></form></div>`;
}

export function notConfigured() {
  return '<div class="signin"><h1>Almost there</h1><p class="muted">This app isn’t connected to the shared journal yet.</p>'
    + '<p><a href="?demo">Try it with made-up entries</a></p></div>';
}
