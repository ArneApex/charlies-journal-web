// HTML for each screen. Pure functions of the current state; app.js puts them on the page.

import { icons } from './icons.js';
import {
  activeDiaper, addDays, addMonths, BOTH, bottleText, canContinue, currentSide, dayKey, diaperLabel, durationMs,
  Fmt, gaps, hasDuration, isBottle, leftNow, otherSide, rightNow, sideLabel, sinceMs, split, startOfDay, summary,
} from './logic.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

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

// ---------- Marks that replace the emoji ----------
// A feed is known by its side chips (L pink, R periwinkle), a diaper by a dot (pee teal, poop amber),
// a note by a line icon. Every mark sits next to a word, so colour is never the only cue.

const chip = (side) => `<span class="sc ${side === 'L' ? 'sl' : 'sr'}">${side}</span>`;
const chips = (sides) => `<span class="sides">${[...(sides === BOTH ? 'LR' : sides || '')].map(chip).join('')}</span>`;
const dot = (kind) => `<span class="dt2 ${kind}"></span>`;
const dots = (d) => (d.pee ? dot('pee') : '') + (d.poop ? dot('poop') : '');
/** Time on one side of a running feed: "9m 05s", "1h 02m". Not "09:05", which reads like a time of day. */
export function sideTime(ms) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const two = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}h ${two(m)}m` : `${m}m ${two(t % 60)}s`;
}
const span = (a, b, side) => `${Fmt.time(a)}<i> – </i>${b == null ? `<span class="nowt ${side === 'R' ? 'sr' : 'sl'}">now</span>` : Fmt.time(b)}`;

function summaryRow(s) {
  let lr = s.leftMs + s.rightMs > 0
    ? `<div class="tl lrs">${chip('L')}<span>${Fmt.durShort(s.leftMs)}</span>${chip('R')}<span>${Fmt.durShort(s.rightMs)}</span></div>`
    : !s.feeds || s.feeds > s.bottles ? `<div class="tl">${!s.feeds ? 'no feeds yet' : s.feedMs ? 'sides not noted' : 'times not noted'}</div>` : '';
  // Bottles count as feeds above; here how much they held.
  if (s.bottles) {
    lr += `<div class="tl lrs bt">${icons.bottleSmall}<span>${s.bottleMl ? `${s.bottleMl} ml` : `${s.bottles} ${s.bottles === 1 ? 'bottle' : 'bottles'}`}</span></div>`;
  }
  return '<div class="tiles">'
    + `<div class="tile t-feed"><div class="tv"><b>${s.feeds}</b><span>${s.feeds === 1 ? 'feed' : 'feeds'}${s.feeds && s.feedMs ? ' · ' + Fmt.durShort(s.feedMs) : ''}</span></div>${lr}</div>`
    + `<div class="tile"><div class="tv">${dot('pee')}<b>${s.pees}</b></div><div class="tl">pee</div></div>`
    + `<div class="tile"><div class="tv">${dot('poop')}<b>${s.poops}</b></div><div class="tl">poop</div></div></div>`;
}

function feedRow(f, now, gapMs, fromEnd, gapAbove) {
  if (isBottle(f)) return bottleRow(f, gapMs, fromEnd, gapAbove);
  const end = f.endMs;
  const live = end == null;
  const times = live || end > f.startMs ? span(f.startMs, end, currentSide(f)) : Fmt.time(f.startMs);
  const sp = split(f, now);
  const multi = sp && f.sides.length > 1 && f.sides !== BOTH;
  // The break belongs between two feeds, so it gets its own line: under the row when the newest
  // is at the top (the previous feed is below), above it when the oldest is at the top.
  const gap = gapMs != null && gapMs > 0
    ? `<span class="gap${gapAbove ? ' above' : ''}">${Fmt.durShort(gapMs)}${fromEnd ? ' break' : ' after previous'}</span>` : '';
  return `<button class="row feed${live ? ' live' : ''}" data-act="edit" data-arg="feeds:${esc(f.id)}">${gapAbove ? gap : ''}`
    + `<span class="rmain"><span class="tm">${times}</span><span class="rb">`
    + `<span class="l1">${f.sides ? chips(f.sides) : '<span>Feed</span>'}${multi ? `<span class="l2">L ${Fmt.durShort(sp[0])} · R ${Fmt.durShort(sp[1])}</span>` : ''}</span>`
    + (f.note.trim() ? `<span class="l3">${esc(f.note)}</span>` : '')
    + `</span>${hasDuration(f) ? `<span class="dur">${Fmt.dur(durationMs(f, now))}</span>` : ''}</span>${gapAbove ? '' : gap}</button>`;
}

/** A bottle: the time, "Bottle" and how much on the right, like a feed's length. */
function bottleRow(f, gapMs, fromEnd, gapAbove) {
  const gap = gapMs != null && gapMs > 0
    ? `<span class="gap${gapAbove ? ' above' : ''}">${Fmt.durShort(gapMs)}${fromEnd ? ' break' : ' after previous'}</span>` : '';
  return `<button class="row feed" data-act="edit" data-arg="feeds:${esc(f.id)}">${gapAbove ? gap : ''}`
    + `<span class="rmain"><span class="tm">${Fmt.time(f.startMs)}</span><span class="rb">`
    + `<span class="l1"><span class="bi">${icons.bottleSmall}</span><span>Bottle</span></span>`
    + (f.note.trim() ? `<span class="l3">${esc(f.note)}</span>` : '')
    + `</span>${f.bottleMl > 0 ? `<span class="dur">${f.bottleMl} ml</span>` : ''}</span>${gapAbove ? '' : gap}</button>`;
}

function diaperRow(d) {
  return `<button class="row" data-act="edit" data-arg="diapers:${esc(d.id)}">`
    + `<span class="rmain"><span class="tm">${Fmt.time(d.timeMs)}</span><span class="rb">`
    + `<span class="l1"><span class="dts">${dots(d)}</span>${diaperLabel(d)}</span>${d.note.trim() ? `<span class="l2">${esc(d.note)}</span>` : ''}</span></span></button>`;
}

function noteRow(n) {
  return `<button class="row" data-act="edit" data-arg="notes:${esc(n.id)}">`
    + `<span class="rmain"><span class="tm">${Fmt.time(n.timeMs)}</span><span class="rb">`
    + `<span class="l1 note"><span class="ni">${icons.note}</span><span class="nt">${esc(n.text)}</span></span></span></span></button>`;
}

/** Everything logged on a day, oldest first (or newest first). */
function entriesHtml(c, from, to, newestFirst) {
  const { store, now, fromEnd } = c;
  const feeds = store.feedsBetween(from, to);
  const diapers = store.diapersBetween(from, to);
  const notes = store.notesBetween(from, to);
  const g = gaps(feeds, store.feedBefore(from), fromEnd);
  const items = [
    ...feeds.map((f) => ({ t: f.startMs, html: () => feedRow(f, now, g.get(f.id), fromEnd, !newestFirst) })),
    ...diapers.map((d) => ({ t: d.timeMs, html: () => diaperRow(d) })),
    ...notes.map((n) => ({ t: n.timeMs, html: () => noteRow(n) })),
  ].sort((a, b) => a.t - b.t);
  if (newestFirst) items.reverse();
  return { html: items.map((i) => i.html()).join(''), count: items.length, feeds, diapers, notes };
}

function openNotesChip(memos) {
  const open = memos.filter((m) => !m.done);
  if (!open.length) return '';
  const count = open.length === 1 ? '1 note' : `${open.length} notes`;
  return `<button class="pinpill" data-act="tab" data-arg="notes" aria-label="${open.length} open ${open.length === 1 ? 'note' : 'notes'}">${icons.pin}<span>${count}</span>${icons.chevron}</button>`;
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

/** "2h 48m" and "ago" apart, so the number can be set large. */
function agoParts(ms) {
  const text = Fmt.ago(ms);
  return text.endsWith(' ago') ? [text.slice(0, -4), 'ago'] : [text, ''];
}

/** The answer to "when did he last eat?": big number, then the feed it refers to. */
function lastFeedHtml(c) {
  const { store, now, fromEnd } = c;
  const last = store.latestFeed();
  if (!last) return '<div class="hero"><div class="hk">No feeds yet</div><div class="hsub">Start the first feed on the left or right.</div></div>';
  const end = last.endMs;
  const side = currentSide(last);
  const [num, unit] = agoParts(now - sinceMs(last, fromEnd));
  if (isBottle(last)) {
    return '<div class="hero"><div class="hk">Last feed</div>'
      + `<div class="hbig">${num}${unit ? `<span>${unit}</span>` : ''}</div>`
      + `<div class="hsub"><span class="tn">${Fmt.time(last.startMs)}</span><i class="sep">·</i>`
      + `<span class="hg"><span class="bi">${icons.bottleSmall}</span><span class="on">${bottleText(last).toLowerCase()}</span></span></div></div>`;
  }
  const detail = end != null && end > last.startMs
    ? `<span class="tn">${span(last.startMs, end)}</span><i>·</i><span>${Fmt.dur(durationMs(last, now))}</span>` : `<span class="tn">${Fmt.time(last.startMs)}</span>`;
  return '<div class="hero">'
    + `<div class="hk">Last feed ${fromEnd ? 'ended' : 'started'}</div>`
    + `<div class="hbig">${num}${unit ? `<span>${unit}</span>` : ''}</div>`
    + `<div class="hsub"><span class="hg">${detail}</span>${side ? `<i class="sep">·</i><span class="hg"><span class="on">ended on</span>${chip(side)}</span>` : ''}</div></div>`;
}

/** The running feed: side, clock, and how the time splits between the sides. */
function runningHtml(running, now) {
  const side = currentSide(running);
  const l = leftNow(running, now);
  const r = rightNow(running, now);
  return `<div class="hero live ${side === 'R' ? 'on-r' : 'on-l'}">`
    + `<div class="hk"><span class="rside"><span class="pulse"></span>${side ? `Feeding on the ${sideLabel(side).toLowerCase()}` : 'Feeding'}</span>`
    + `<button class="started" data-act="edit" data-arg="feeds:${esc(running.id)}">Started ${Fmt.time(running.startMs)}${icons.pencil}</button></div>`
    + `<div class="hbig clock" data-live="clock">${Fmt.clock(durationMs(running, now))}</div>`
    + `<div class="split"><span class="se${side === 'L' ? ' act' : ''}">${chip('L')}<span data-live="left">${sideTime(l)}</span></span>`
    + `<span class="sbar2"><i class="sl${l ? '' : ' zero'}" data-live="lbar" style="flex:${l}"></i><i class="sr${r ? '' : ' zero'}" data-live="rbar" style="flex:${r}"></i></span>`
    + `<span class="se${side === 'R' ? ' act' : ''}"><span data-live="right">${sideTime(r)}</span>${chip('R')}</span></div></div>`;
}

const STRIP_MS = 12 * 3600000;

/** The last 12 hours to scale: feeds as blocks in their side's colour, diapers as dots below. */
function stripHtml(c) {
  const { store, now } = c;
  const from = now - STRIP_MS;
  const pct = (ms) => ((Math.max(from, Math.min(now, ms)) - from) / STRIP_MS * 100).toFixed(2);
  const blocks = store.feedsBetween(from - STRIP_MS, now + 1)
    .filter((f) => (f.endMs ?? now) > from || (isBottle(f) && f.startMs >= from))
    .map((f) => {
      // A bottle is a moment: a short green mark.
      if (isBottle(f)) return `<i class="sb bt" style="left:calc(${pct(f.startMs)}% - 2px)"></i>`;
      const a = Math.max(from, f.startMs);
      const b = Math.min(now, f.endMs ?? now);
      const both = f.sides === BOTH || (f.sides.includes('L') && f.sides.includes('R'));
      const cls = both ? 'lr' : f.sides.includes('L') ? 'sl' : 'sr';
      return `<i class="sb ${cls}${f.endMs == null ? ' open' : ''}" style="left:${pct(a)}%;width:max(3px, ${((b - a) / STRIP_MS * 100).toFixed(2)}%)"></i>`;
    }).join('');
  const marks = store.diapersBetween(from, now + 1)
    .map((d) => `<i class="sd" style="left:${Math.min(98.5, Math.max(1.5, pct(d.timeMs)))}%">${dots(d)}</i>`).join('');
  // A label every three hours, on the hour, with a faint line through the bar.
  let lines = '';
  let labels = '';
  const first = new Date(from);
  first.setMinutes(0, 0, 0);
  for (let t = first.getTime(); t < now; t += 3600000) {
    if (t <= from || new Date(t).getHours() % 3 !== 0) continue;
    lines += `<i class="sg" style="left:${pct(t)}%"></i>`;
    if (now - t < 75 * 60000) continue; // too close to "now" for its own label
    labels += Number(pct(t)) < 5 ? `<i class="st first">${Fmt.time(t)}</i>` : `<i class="st" style="left:${pct(t)}%">${Fmt.time(t)}</i>`;
  }
  return `<div class="strip" aria-label="Feeds in the last 12 hours"><div class="sbar">${lines}${blocks}<i class="snow"></i></div>`
    + `<div class="sdots">${marks}</div><div class="saxis">${labels}<i class="st now">now</i></div></div>`;
}

/** Until this hour, Today also lists the day before: at 2 at night, the evening still matters. */
const NIGHT_UNTIL_HOUR = 6;

/** The line between today's entries and the day before's, with that day's totals. */
function yesterdayLine(e, now) {
  const s = summary(e.feeds, e.diapers, now);
  const totals = [`${s.feeds} ${s.feeds === 1 ? 'feed' : 'feeds'}`, ...(s.feedMs ? [Fmt.durShort(s.feedMs)] : []), `${s.pees} pee`, `${s.poops} poop`];
  return `<div class="daysep"><span class="dsd">Yesterday</span><span class="dss">${totals.join(' · ')}</span></div>`;
}

export function today(c) {
  const { store, now } = c;
  const day = startOfDay(now);
  const j = store.journal();
  const age = Fmt.age(j.birthDate, day);
  const e = entriesHtml(c, day, addDays(day, 1), true);
  const s = summary(e.feeds, e.diapers, now);
  const running = store.runningFeed();
  // Before 6 in the morning the day before follows today's entries, under a line with its totals.
  const y = new Date(now).getHours() < NIGHT_UNTIL_HOUR ? entriesHtml(c, addDays(day, -1), day, true) : null;
  const earlier = y?.count ? yesterdayLine(y, now) + `<div class="list">${y.html}</div>` : '';
  const empty = y?.count ? 'Nothing logged since midnight yet.' : 'Nothing logged yet today. Use the buttons below.';
  // The screen opens on the one number people look for: time since the last feed, or the running
  // clock. The date, the age and the open notes share one line above it.
  return `<header class="bhdr"><span class="bdate">${Fmt.shortDate(day)}${age ? ` · ${esc(age)}` : ''}</span>${openNotesChip(store.memos())}`
    + `<button class="addbtn${c.menu ? ' on' : ''}" data-act="add-menu" aria-label="Add a feed, diaper or note by hand" aria-expanded="${c.menu ? 'true' : 'false'}">${icons.plus}</button>`
    + (c.menu ? addMenu(day) : '') + '</header>'
    + statusBanner(store)
    + `<div class="pad">${running ? runningHtml(running, now) : lastFeedHtml(c)}${stripHtml(c)}${summaryRow(s)}</div>`
    + (e.count ? `<div class="list today">${e.html}</div>` : `<p class="empty">${empty}</p>`)
    + earlier;
}

/** What + offers: things logged after the fact, at a time of your choosing. */
function addMenu(day) {
  const item = (kind, mark, label) => `<button class="mitem" data-act="add" data-arg="${kind}:${day}">${mark}<span>${label}</span></button>`;
  return `<div class="addmenu" role="menu">`
    + item('feeds', `<span class="sides">${chip('L')}${chip('R')}</span>`, 'Feed')
    + item('bottle', `<span class="bi">${icons.bottle}</span>`, 'Bottle')
    + item('diapers', `<span class="dts">${dot('pee')}${dot('poop')}</span>`, 'Diaper')
    + item('notes', `<span class="ni">${icons.note}</span>`, 'Note') + '</div>';
}

/** The fixed panel at the bottom of Today: feeding timer and diaper buttons. */
export function panel(c) {
  const { store, now } = c;
  const running = store.runningFeed();
  let top;
  if (running) {
    const side = currentSide(running);
    const to = side ? otherSide(side) : 'L';
    top = `<div class="btns"><button class="big start ${to === 'L' ? 'sl' : 'sr'}" data-act="switch">${icons.swap}<span>Switch to ${sideLabel(to)}</span></button>`
      + `<button class="big stop" data-act="stop">${icons.stop}<span>Stop</span></button></div>`;
  } else {
    // Left, Right and Bottle. The play icon says "start"; within 10 minutes of a stop the line
    // under the side says "continue", since starting again continues that feed.
    const continuing = canContinue(store.latestFeed(), now);
    const lastSide = store.lastSideUsed();
    const start = (side) => {
      const hint = continuing ? 'continue' : lastSide === side ? 'used last' : '';
      return `<button class="big start ${side === 'L' ? 'sl' : 'sr'}" data-act="start" data-arg="${side}" aria-label="${continuing ? 'Continue' : 'Start'} ${sideLabel(side)}">${icons.play}`
        + `<span>${sideLabel(side)}${hint ? `<small>${hint}</small>` : ''}</span></button>`;
    };
    top = `<div class="btns">${start('L')}${start('R')}<button class="big bottle" data-act="bottle">${icons.bottle}<span>Bottle</span></button></div>`;
  }
  // Pee and Poop light up for the diaper of the last 15 minutes: tapping the other one adds it to
  // that diaper, tapping a lit one takes it off again.
  const active = activeDiaper(store.latestDiaper(), now);
  const dbtn = (which, word) => {
    const lit = !!active?.[which];
    return `<button class="mid ${which}${lit ? ' sel' : ''}" data-act="diaper" data-arg="${which}">`
      + (lit ? `${icons.tick}<span>${word} ${Fmt.time(active.timeMs)}</span>` : `<span class="dts">${dot(which)}</span><span>${word}</span>`) + '</button>';
  };
  // Saved here but not confirmed by the server for a couple of seconds: the other phone doesn't
  // have it yet. Locking the phone now would hold it back until the app is opened again.
  const s = store.status();
  const waiting = s.unsentSince && now - s.unsentSince > 2000
    ? `<div class="sending">${s.online ? 'Sending to the other phone… keep the app open a moment' : 'Offline: this goes to the other phone once you’re back online'}</div>`
    : '';
  return `<section class="panel">${waiting}${top}<div class="btns">${dbtn('pee', 'Pee')}${dbtn('poop', 'Poop')}</div></section>`;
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
    + `<div class="dtitle"><div class="dt">${Fmt.dayMonth(dayMs)}</div><div class="sub">${[Fmt.weekday(dayMs), age].filter(Boolean).map(esc).join(' · ')}</div></div>`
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
  const notes = store.notesBetween(monthMs, next);
  const byDay = new Map();
  const bucket = (ms) => {
    const k = dayKey(ms);
    if (!byDay.has(k)) byDay.set(k, { feeds: 0, pees: 0, poops: 0, diapers: 0, notes: 0 });
    return byDay.get(k);
  };
  feeds.forEach((f) => { bucket(f.startMs).feeds += 1; });
  diapers.forEach((d) => { const b = bucket(d.timeMs); b.diapers += 1; if (d.pee) b.pees += 1; if (d.poop) b.poops += 1; });
  notes.forEach((n) => { bucket(n.timeMs).notes += 1; });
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
    // One count per line: emoji on the left, number on the right, so the digits line up.
    const line = (emoji, n, cls = '') => `<span class="cl${cls}"><i>${emoji}</i><b>${n}</b></span>`;
    let lines = '';
    if (b && b.feeds) lines += line('🍼', b.feeds);
    else if (k === birth) lines += '<span class="cl star">⭐</span>';
    if (b && b.diapers) lines += line('💧', b.pees) + line('💩', b.poops);
    // Notes written on that day. Left out when there are none.
    if (b && b.notes) lines += line('📝', b.notes, ' n');
    cls.push('tap');
    cells.push(`<button class="${cls.join(' ')}" data-act="open-day" data-arg="${ms}"><span class="cd">${d}</span>${lines}</button>`);
  }
  return `<div class="monthhdr"><h1>${Fmt.month(monthMs)}</h1>`
    + `<button class="icon" data-act="month" data-arg="-1" aria-label="Previous month">${icons.prev}</button>`
    + `<button class="icon" data-act="month" data-arg="1" aria-label="Next month">${icons.next}</button></div>`
    + '<div class="wk">' + ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => `<span>${w}</span>`).join('') + '</div>'
    + `<div class="grid">${cells.join('')}</div>`
    + '<p class="hint"><span>Tap a day to see everything logged.</span><span>🍼 feeds · 💧 pee · 💩 poop · 📝 notes</span></p>';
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
