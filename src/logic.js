// The journal's rules, shared by every screen. They mirror the Android app exactly, so a feed
// started on one phone and stopped on the other adds up the same way on both.

export const BOTH = 'B';

export const sideLabel = (s) => (s === 'L' ? 'Left' : 'Right');
export const otherSide = (s) => (s === 'L' ? 'R' : 'L');

// ---------- Feeds ----------

/** The side being used now (the last letter of `sides`), or null. */
export const currentSide = (f) => (f.sides === BOTH ? null : f.sides.slice(-1) || null);
export const firstSide = (f) => (f.sides === BOTH ? null : f.sides.charAt(0) || null);

/** From the start to the end (or now), pauses included. */
export const spanMs = (f, now) => Math.max(0, (f.endMs ?? now) - f.startMs);

/**
 * How long he fed: the time on each side together. When a stopped feed was picked up again, the
 * pause in between doesn't count. A feed without a split (entered by hand) counts from start to end.
 */
export function durationMs(f, now) {
  const span = spanMs(f, now);
  const live = f.endMs == null && currentSide(f) != null;
  if (!live && (f.leftMs || 0) + (f.rightMs || 0) <= 0) return span;
  return Math.min(span, Math.max(0, leftNow(f, now) + rightNow(f, now)));
}

/** True when an end time was recorded (not just "fed at 06:00"). */
export const hasDuration = (f) => f.endMs == null || f.endMs > f.startMs;

const liveSegment = (f, now) =>
  f.endMs == null && f.sideSinceMs != null ? Math.max(0, now - f.sideSinceMs) : 0;

export const leftNow = (f, now) => f.leftMs + (currentSide(f) === 'L' ? liveSegment(f, now) : 0);
export const rightNow = (f, now) => f.rightMs + (currentSide(f) === 'R' ? liveSegment(f, now) : 0);

/** [left, right] time, or null when the split isn't known. */
export function split(f, now) {
  if (f.endMs == null || f.leftMs + f.rightMs > 0) return [leftNow(f, now), rightNow(f, now)];
  if (f.sides === 'L') return [durationMs(f, now), 0];
  if (f.sides === 'R') return [0, durationMs(f, now)];
  return null;
}

/** "Left → Right", "Both sides" */
export function sidesLabel(sides) {
  if (!sides) return '';
  if (sides === BOTH) return 'Both sides';
  return [...sides].map(sideLabel).join(' → ');
}

/** "L→R", "L+R" */
export function sidesShort(sides) {
  if (!sides) return '';
  if (sides === BOTH) return 'L+R';
  return [...sides].join('→');
}

export function newFeed(side, now) {
  return { id: uuid(), startMs: now, endMs: null, sides: side, leftMs: 0, rightMs: 0, sideSinceMs: now, note: '' };
}

/** Adds the current side's live time to its total. Returns [left, right]. */
function bank(f, now) {
  const seg = f.sideSinceMs != null ? Math.max(0, now - f.sideSinceMs) : 0;
  switch (currentSide(f)) {
    case 'L': return [f.leftMs + seg, f.rightMs];
    case 'R': return [f.leftMs, f.rightMs + seg];
    default: return [f.leftMs, f.rightMs];
  }
}

export function switchTo(f, side, now) {
  const [leftMs, rightMs] = bank(f, now);
  return { ...f, sides: f.sides + side, leftMs, rightMs, sideSinceMs: now };
}

export function stopped(f, now) {
  const [leftMs, rightMs] = bank(f, now);
  return { ...f, endMs: now, leftMs, rightMs, sideSinceMs: null };
}

/** How long after a stop a start still continues the same feed (he wanted more after all). */
export const CONTINUE_MS = 10 * 60000;

/** True when `f` was stopped less than 10 minutes ago, so a start would continue it. */
export function canContinue(f, now) {
  return !!f && f.endMs != null && f.endMs > f.startMs && now - f.endMs >= 0 && now - f.endMs <= CONTINUE_MS;
}

/**
 * The same feed again, now on `side`. The pause doesn't count in the feed's length (durationMs)
 * or in the time per side.
 */
export function continued(f, side, now) {
  let leftMs = f.leftMs;
  let rightMs = f.rightMs;
  if (leftMs + rightMs === 0) {
    // Entered by hand on one side: that side had the whole time so far.
    const sofar = Math.max(0, (f.endMs ?? now) - f.startMs);
    if (f.sides === 'L') leftMs = sofar;
    else if (f.sides === 'R') rightMs = sofar;
  }
  const known = f.sides === BOTH ? '' : f.sides || '';
  const sides = known.slice(-1) === side ? known : known + side;
  return { ...f, endMs: null, sides, leftMs, rightMs, sideSinceMs: now };
}

/** A finished feed after its times or sides were edited by hand. Keeps the per-side split sensible. */
export function edited(old, newStart, newEnd, newSides, note) {
  let left = old.leftMs;
  let right = old.rightMs;
  const duration = Math.max(0, newEnd - newStart);
  if (newSides !== old.sides) {
    if (newSides === 'L') { left = duration; right = 0; }
    else if (newSides === 'R') { left = 0; right = duration; }
    else { left = 0; right = 0; }
  } else if (left + right > 0) {
    const oldEnd = old.endMs ?? newEnd;
    const moreAtStart = old.startMs - newStart;
    const moreAtEnd = newEnd - oldEnd;
    const first = firstSide(old);
    if (first === 'L') left += moreAtStart;
    else if (first === 'R') right += moreAtStart;
    const cur = currentSide(old);
    if (cur === 'L') left += moreAtEnd;
    else if (cur === 'R') right += moreAtEnd;
    left = Math.max(0, left);
    right = Math.max(0, right);
  }
  return { ...old, startMs: newStart, endMs: newEnd, sides: newSides, leftMs: left, rightMs: right, sideSinceMs: null, note };
}

/** The running feed after its start time was corrected. */
export function editedRunning(old, newStart, note) {
  if (old.sides.length <= 1) {
    // No switch yet: the current side started when the feed started.
    return { ...old, startMs: newStart, sideSinceMs: newStart, note };
  }
  const moreAtStart = old.startMs - newStart;
  let left = old.leftMs;
  let right = old.rightMs;
  const first = firstSide(old);
  if (first === 'L') left = Math.max(0, left + moreAtStart);
  else if (first === 'R') right = Math.max(0, right + moreAtStart);
  return { ...old, startMs: newStart, leftMs: left, rightMs: right, note };
}

// ---------- Bottles ----------
// A bottle is a feed with an amount (bottleMl; 0 = not noted). It's a moment (its end is its
// start) without sides, and counts as a feed everywhere: time since, breaks, the day's count.

export const isBottle = (f) => f != null && f.bottleMl != null;

/** "Bottle 40 ml", or "Bottle" when the amount wasn't noted. */
export const bottleText = (f) => (f.bottleMl > 0 ? `Bottle ${f.bottleMl} ml` : 'Bottle');

// ---------- Diapers ----------

export function diaperLabel(d) {
  if (d.pee && d.poop) return 'Pee + poop';
  if (d.poop) return 'Poop';
  if (d.pee) return 'Pee';
  return 'Dry diaper';
}

export function diaperEmoji(d) {
  if (d.pee && d.poop) return '💧💩';
  if (d.poop) return '💩';
  if (d.pee) return '💧';
  return '🧷';
}

/** How long a diaper stays selected: Pee and Poop tapped within this time are one diaper. */
export const DIAPER_WINDOW_MS = 15 * 60000;

/** The latest diaper if it's still selected, else null. */
export function activeDiaper(latest, now) {
  return latest && latest.timeMs > now - DIAPER_WINDOW_MS && latest.timeMs <= now + 60000 ? latest : null;
}

// ---------- Days ----------

export function summary(feeds, diapers, now) {
  let feedMs = 0;
  let leftMs = 0;
  let rightMs = 0;
  for (const f of feeds) {
    feedMs += durationMs(f, now);
    const s = split(f, now);
    if (s) { leftMs += s[0]; rightMs += s[1]; }
  }
  return {
    feeds: feeds.length,
    feedMs,
    leftMs,
    rightMs,
    pees: diapers.filter((d) => d.pee).length,
    poops: diapers.filter((d) => d.poop).length,
    diapers: diapers.length,
    bottles: feeds.filter(isBottle).length,
    bottleMl: feeds.reduce((sum, f) => sum + (f.bottleMl > 0 ? f.bottleMl : 0), 0),
  };
}

/** The moment "time since" counts from for a feed: its end, or its start. */
export function sinceMs(f, fromEnd) {
  return fromEnd && f.endMs != null && f.endMs > f.startMs ? f.endMs : f.startMs;
}

/** Feed id -> time since the previous feed (from its end or its start). */
export function gaps(feeds, feedBefore, fromEnd) {
  const out = new Map();
  let prev = feedBefore ? sinceMs(feedBefore, fromEnd) : null;
  for (const f of feeds) {
    if (prev != null) out.set(f.id, f.startMs - prev);
    prev = sinceMs(f, fromEnd);
  }
  return out;
}

// ---------- Time ----------

export function startOfDay(ms) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function addDays(dayMs, n) {
  const d = new Date(dayMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime();
}

export function startOfMonth(ms) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

export function addMonths(monthMs, n) {
  const d = new Date(monthMs);
  return new Date(d.getFullYear(), d.getMonth() + n, 1).getTime();
}

const pad = (n) => String(n).padStart(2, '0');

/** "2026-12-13" for a moment, in local time. */
export function dayKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Start of the day for "2026-12-13", or null. */
export function parseDayKey(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key || '');
  if (!m) return null;
  return new Date(+m[1], +m[2] - 1, +m[3]).getTime();
}

/** "12:27" for a moment. */
export function hhmm(ms) {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** A moment from a day key and "HH:MM", or null. */
export function at(dayKeyStr, hhmmStr) {
  const day = parseDayKey(dayKeyStr);
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmmStr || '');
  if (day == null || !m) return null;
  const d = new Date(day);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), +m[1], +m[2]).getTime();
}

/** Puts an end time ("HH:MM") on the start's day, or the next day if that's before the start. */
export function normalizeEnd(start, hhmmStr) {
  const sameDay = at(dayKey(start), hhmmStr);
  if (sameDay == null) return start;
  return sameDay < start ? at(dayKey(addDays(startOfDay(start), 1)), hhmmStr) : sameDay;
}

/** Now, if the day is today; otherwise noon on that day. */
export function defaultTime(dayMs, now) {
  return startOfDay(now) === dayMs ? now : dayMs + 12 * 3600000;
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const Fmt = {
  time: hhmm,
  /** "Sun 13 Dec" */
  shortDate(ms) {
    const d = new Date(ms);
    return `${DAYS[d.getDay()].slice(0, 3)} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
  },
  /** "Sunday 13 December" */
  longDate(ms) {
    const d = new Date(ms);
    return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  },
  /** "13 December" */
  dayMonth(ms) {
    const d = new Date(ms);
    return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  },
  /** "Sunday" */
  weekday(ms) {
    return DAYS[new Date(ms).getDay()];
  },
  /** "December 2026" */
  month(ms) {
    const d = new Date(ms);
    return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  },
  /** "45 min", "1h 05" */
  dur(ms) {
    const m = Math.max(0, Math.floor(ms / 60000));
    return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${pad(m % 60)}`;
  },
  /** "45m", "1h05" */
  durShort(ms) {
    const m = Math.max(0, Math.floor(ms / 60000));
    return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${pad(m % 60)}`;
  },
  /** Live timer: "04:12" or "1:04:12" */
  clock(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
  },
  /** "just now", "25m ago", "1h 05m ago" */
  ago(ms) {
    const m = Math.max(0, Math.floor(ms / 60000));
    if (m < 1) return 'just now';
    if (m < 60) return `${m}m ago`;
    return `${Math.floor(m / 60)}h ${pad(m % 60)}m ago`;
  },
  /** "3 days old", from a birth day key and a day. */
  age(birthKey, dayMs) {
    const birth = parseDayKey(birthKey);
    if (birth == null) return null;
    const days = Math.round((startOfDay(dayMs) - birth) / 86400000);
    if (days < 0) return null;
    if (days === 0) return 'Born today';
    if (days === 1) return '1 day old';
    if (days < 28) return `${days} days old`;
    const w = Math.floor(days / 7);
    const d = days % 7;
    return d === 0 ? `${w} weeks old` : `${w} weeks ${d} days old`;
  },
};

export function uuid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** A plain-text version of a day, for sharing. Mirrors the Android app's "Share this day". */
export function dayText(dayMs, feeds, diapers, notes, birthKey, now) {
  const s = summary(feeds, diapers, now);
  const age = Fmt.age(birthKey, dayMs);
  const lines = [];
  lines.push(`Charlie — ${Fmt.longDate(dayMs)}${age ? ` (${age})` : ''}`);
  let feedLine = `Feeds: ${s.feeds} · ${Fmt.dur(s.feedMs)}`;
  if (s.leftMs + s.rightMs > 0) feedLine += ` (L ${Fmt.durShort(s.leftMs)} · R ${Fmt.durShort(s.rightMs)})`;
  if (s.bottles) feedLine += ` · ${s.bottles} ${s.bottles === 1 ? 'bottle' : 'bottles'}${s.bottleMl ? ` (${s.bottleMl} ml)` : ''}`;
  lines.push(feedLine);
  lines.push(`Diapers: ${s.diapers} (pee ${s.pees} · poop ${s.poops})`);
  lines.push('');
  const entries = [
    ...feeds.map((f) => ({ t: f.startMs, f })),
    ...diapers.map((d) => ({ t: d.timeMs, d })),
    ...notes.map((n) => ({ t: n.timeMs, n })),
  ].sort((a, b) => a.t - b.t);
  for (const e of entries) {
    if (e.f && isBottle(e.f)) {
      const base = `${hhmm(e.f.startMs)} 🍼 ${bottleText(e.f)}`;
      lines.push(e.f.note.trim() ? `${base} · ${e.f.note.trim()}` : base);
    } else if (e.f) {
      const f = e.f;
      const times = f.endMs == null ? `${hhmm(f.startMs)}–now`
        : f.endMs > f.startMs ? `${hhmm(f.startMs)}–${hhmm(f.endMs)}` : hhmm(f.startMs);
      const parts = [`${times} 🍼`];
      if (hasDuration(f)) parts.push(Fmt.dur(durationMs(f, now)));
      const sides = sidesLabel(f.sides);
      if (sides) parts.push(sides);
      if (f.note.trim()) parts.push(f.note.trim());
      lines.push(parts.join(' · '));
    } else if (e.d) {
      const d = e.d;
      const base = `${hhmm(d.timeMs)} ${diaperEmoji(d)} ${diaperLabel(d)}`;
      lines.push(d.note.trim() ? `${base} · ${d.note.trim()}` : base);
    } else {
      lines.push(`${hhmm(e.n.timeMs)} 📝 ${e.n.text.trim()}`);
    }
  }
  return lines.join('\n').trimEnd();
}
