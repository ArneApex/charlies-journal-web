// A store that lives only on this device, with made-up entries. Used for trying the app out
// (?demo) and for testing the screens without a Firebase project.

import { Cache } from './cache.js';
import { addDays, startOfDay, uuid } from './logic.js';

const KEY = 'cj-demo-v1';

function seed(cache) {
  const today = startOfDay(Date.now());
  const yesterday = addDays(today, -1);
  const birth = addDays(today, -3);
  const min = 60000;
  const at = (day, h, m) => day + h * 3600000 + m * min;
  const feed = (day, h, m, len, sides, left, right, note = '') => {
    const s = at(day, h, m);
    cache.set('feeds', { id: uuid(), startMs: s, endMs: s + len * min, sides, leftMs: left * min, rightMs: right * min, sideSinceMs: null, note, updatedMs: 1, deleted: false });
  };
  const diaper = (day, h, m, pee, poop, note = '') =>
    cache.set('diapers', { id: uuid(), timeMs: at(day, h, m), pee, poop, note, updatedMs: 1, deleted: false });
  feed(yesterday, 7, 10, 30, 'LR', 16, 14);
  feed(yesterday, 10, 5, 25, 'RL', 12, 13);
  diaper(yesterday, 10, 40, true, false);
  feed(yesterday, 13, 20, 35, 'L', 0, 0, '+1 syringe');
  diaper(yesterday, 14, 0, true, true);
  feed(yesterday, 16, 45, 28, 'RL', 15, 13);
  feed(yesterday, 20, 10, 40, 'LR', 22, 18);
  diaper(yesterday, 21, 5, true, false);
  feed(yesterday, 23, 30, 30, 'R', 0, 30);
  const now = Date.now();
  const hoursToday = (now - today) / 3600000;
  if (hoursToday > 3) feed(today, 2, 15, 32, 'LR', 17, 15);
  if (hoursToday > 3.5) diaper(today, 2, 55, true, false);
  if (hoursToday > 6) feed(today, 5, 40, 26, 'RL', 14, 12);
  if (hoursToday > 9.5) feed(today, 9, 0, 30, 'LR', 15, 15);
  if (hoursToday > 10) diaper(today, 9, 40, true, true, 'Yellow');
  cache.set('notes', { id: uuid(), timeMs: at(yesterday, 15, 30), text: 'Weighed 3.4 kg at the midwife', updatedMs: 1, deleted: false });
  cache.set('memos', { id: uuid(), text: 'Questions for the nurse: rash around the eye, how long between feeds at night?', done: false, createdMs: at(yesterday, 18, 0), doneMs: null, updatedMs: 1, deleted: false });
  cache.set('memos', { id: uuid(), text: 'Don’t forget: name registration on borger.dk', done: false, createdMs: at(yesterday, 18, 5), doneMs: null, updatedMs: 1, deleted: false });
  const b = new Date(birth);
  cache.journal = { birthDate: `${b.getFullYear()}-${String(b.getMonth() + 1).padStart(2, '0')}-${String(b.getDate()).padStart(2, '0')}` };
}

export function createDemoStore() {
  const cache = new Cache();
  const listeners = new Set();
  const authListeners = new Set();
  let user = { email: 'demo@example.com' };

  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved) {
      for (const kind of Object.keys(cache.maps)) for (const o of saved[kind] || []) cache.set(kind, o);
      cache.journal = saved.journal || {};
    } else {
      seed(cache);
    }
  } catch {
    seed(cache);
  }

  const save = () => {
    try {
      const out = { journal: cache.journal };
      for (const kind of Object.keys(cache.maps)) out[kind] = [...cache.maps[kind].values()];
      localStorage.setItem(KEY, JSON.stringify(out));
    } catch { /* storage full or blocked: fine for a demo */ }
  };
  const emit = () => {
    save();
    listeners.forEach((fn) => fn());
  };

  return {
    mode: 'demo',
    get user() { return user; },
    get authKnown() { return true; },
    onAuth(fn) { authListeners.add(fn); setTimeout(() => fn(user), 0); },
    onChange(fn) { listeners.add(fn); },
    async signIn(email) { user = { email }; authListeners.forEach((fn) => fn(user)); },
    async signOut() { user = null; authListeners.forEach((fn) => fn(user)); },
    status: () => ({ pending: false, fromCache: false, lastSyncMs: Date.now(), error: '', online: navigator.onLine }),

    feedsBetween: (a, b) => cache.feedsBetween(a, b),
    diapersBetween: (a, b) => cache.diapersBetween(a, b),
    notesBetween: (a, b) => cache.notesBetween(a, b),
    memos: () => cache.memos(),
    runningFeed: () => cache.runningFeed(),
    latestFeed: () => cache.latestFeed(),
    latestDiaper: () => cache.latestDiaper(),
    lastSideUsed: () => cache.lastSideUsed(),
    latestBottle: () => cache.latestBottle(),
    feedBefore: (ms) => cache.feedBefore(ms),
    get: (kind, id) => cache.get(kind, id),
    journal: () => cache.journal || {},
    refresh() {},
    async ensureRange() {},

    put(kind, obj) {
      const cur = cache.get(kind, obj.id);
      cache.set(kind, { ...obj, updatedMs: Math.max(Date.now(), (cur?.updatedMs ?? 0) + 1), deleted: false });
      emit();
    },
    remove(kind, id) {
      const cur = cache.get(kind, id);
      if (cur) cache.set(kind, { ...cur, deleted: true, updatedMs: Date.now() });
      emit();
    },
    setJournal(fields) {
      cache.journal = { ...cache.journal, ...fields };
      emit();
    },
  };
}
