// What the app currently knows, kept in memory. Both stores (Firebase and the demo) fill it.
// Deleted entries stay here as tombstones ({ deleted: true }) and are filtered out of every query.

export const KINDS = ['feeds', 'diapers', 'notes', 'memos'];

export class Cache {
  constructor() {
    this.clear();
  }

  clear() {
    this.maps = { feeds: new Map(), diapers: new Map(), notes: new Map(), memos: new Map() };
    this.journal = {};
  }

  set(kind, obj) {
    this.maps[kind].set(obj.id, obj);
  }

  get(kind, id) {
    return this.maps[kind].get(id) || null;
  }

  live(kind) {
    const out = [];
    for (const v of this.maps[kind].values()) if (!v.deleted) out.push(v);
    return out;
  }

  feedsBetween(from, to) {
    return this.live('feeds').filter((f) => f.startMs >= from && f.startMs < to).sort((a, b) => a.startMs - b.startMs);
  }

  diapersBetween(from, to) {
    return this.live('diapers').filter((d) => d.timeMs >= from && d.timeMs < to).sort((a, b) => a.timeMs - b.timeMs);
  }

  notesBetween(from, to) {
    return this.live('notes').filter((n) => n.timeMs >= from && n.timeMs < to).sort((a, b) => a.timeMs - b.timeMs);
  }

  memos() {
    return this.live('memos').sort((a, b) => (a.done - b.done) || (a.createdMs - b.createdMs));
  }

  runningFeed() {
    let best = null;
    for (const f of this.live('feeds')) if (f.endMs == null && (!best || f.startMs > best.startMs)) best = f;
    return best;
  }

  latestFeed() {
    let best = null;
    for (const f of this.live('feeds')) if (!best || f.startMs > best.startMs) best = f;
    return best;
  }

  /** The side the last breastfeed ended on ('L' or 'R'). Bottles and feeds without a side are skipped. */
  lastSideUsed() {
    let best = null;
    for (const f of this.live('feeds')) {
      if (f.bottleMl != null || !f.sides || f.sides === 'B') continue;
      if (!best || f.startMs > best.startMs) best = f;
    }
    return best ? best.sides.slice(-1) : null;
  }

  /** The last bottle with an amount, for the bottle sheet's starting amount. */
  latestBottle() {
    let best = null;
    for (const f of this.live('feeds')) if (f.bottleMl > 0 && (!best || f.startMs > best.startMs)) best = f;
    return best;
  }

  latestDiaper() {
    let best = null;
    for (const d of this.live('diapers')) if (!best || d.timeMs > best.timeMs) best = d;
    return best;
  }

  feedBefore(ms) {
    let best = null;
    for (const f of this.live('feeds')) if (f.startMs < ms && (!best || f.startMs > best.startMs)) best = f;
    return best;
  }
}

/** Firestore document fields for an entry. The Android app writes exactly the same shape. */
export function toFields(kind, o) {
  switch (kind) {
    case 'feeds': {
      const f = {
        startMs: o.startMs, endMs: o.endMs ?? null, sides: o.sides || '', leftMs: o.leftMs || 0,
        rightMs: o.rightMs || 0, sideSinceMs: o.sideSinceMs ?? null, note: o.note || '',
      };
      // Only bottles carry an amount (0 = not noted); breastfeeds look as they always did.
      if (o.bottleMl != null) f.bottleMl = o.bottleMl;
      return f;
    }
    case 'diapers':
      return { timeMs: o.timeMs, pee: !!o.pee, poop: !!o.poop, note: o.note || '' };
    case 'notes':
      return { timeMs: o.timeMs, text: o.text || '' };
    case 'memos':
      return { text: o.text || '', done: !!o.done, createdMs: o.createdMs, doneMs: o.doneMs ?? null };
    default:
      throw new Error('Unknown kind ' + kind);
  }
}

const num = (v) => (typeof v === 'number' ? v : v == null ? 0 : Number(v) || 0);
const numOrNull = (v) => (v == null ? null : num(v));

/** An entry from Firestore document data. */
export function fromFields(kind, id, d) {
  const base = { id, updatedMs: num(d.updatedMs), deleted: !!d.deleted, by: d.by || '' };
  switch (kind) {
    case 'feeds':
      return {
        ...base, startMs: num(d.startMs), endMs: numOrNull(d.endMs), sides: d.sides || '',
        leftMs: num(d.leftMs), rightMs: num(d.rightMs), sideSinceMs: numOrNull(d.sideSinceMs), note: d.note || '',
        bottleMl: numOrNull(d.bottleMl),
      };
    case 'diapers':
      return { ...base, timeMs: num(d.timeMs), pee: !!d.pee, poop: !!d.poop, note: d.note || '' };
    case 'notes':
      return { ...base, timeMs: num(d.timeMs), text: d.text || '' };
    case 'memos':
      return { ...base, text: d.text || '', done: !!d.done, createdMs: num(d.createdMs), doneMs: numOrNull(d.doneMs) };
    default:
      throw new Error('Unknown kind ' + kind);
  }
}
