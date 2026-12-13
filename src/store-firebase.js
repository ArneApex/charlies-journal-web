// The real store: Firebase sign-in plus Firestore, shared with the Android app.
//
// Layout: journals/{journal}/{feeds|diapers|notes|memos}/{id}. Every write carries `updatedMs`
// (the newest edit wins; the security rules refuse older ones) and `syncedAt` (server time,
// which the Android app uses to fetch only what changed). Deletes leave a tombstone.

import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getDocsFromCache,
  initializeFirestore,
  limit,
  memoryLocalCache,
  onSnapshot,
  orderBy,
  persistentLocalCache,
  persistentSingleTabManager,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { Cache, fromFields, toFields } from './cache.js';
import { addDays, startOfDay } from './logic.js';

export function createFirebaseStore(config, journalId) {
  const app = initializeApp(config);
  const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
  let db;
  try {
    db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentSingleTabManager({}) }) });
  } catch (e) {
    console.warn('Offline cache unavailable, using memory only', e);
    db = initializeFirestore(app, { localCache: memoryLocalCache() });
  }

  const cache = new Cache();
  const listeners = new Set();
  const authListeners = new Set();
  let user = null;
  let authKnown = false;
  let unsubs = [];
  let windowFrom = 0;
  const loaded = new Set();
  const status = { pending: false, fromCache: true, lastSyncMs: 0, error: '' };

  const col = (kind) => collection(db, 'journals', journalId, kind);
  const journalRef = () => doc(db, 'journals', journalId);
  const emit = () => listeners.forEach((fn) => fn());

  function onError(err) {
    console.error(err);
    status.error = err?.code === 'permission-denied'
      ? 'This account isn’t allowed to read the journal. Check that its email is in the Firestore rules.'
      : 'Sync problem: ' + (err?.message || err);
    emit();
  }

  function merge(kind, d) {
    cache.set(kind, fromFields(kind, d.id, d.data({ serverTimestamps: 'estimate' })));
  }

  async function refetch(kind, id) {
    try {
      const snap = await getDoc(doc(col(kind), id));
      if (snap.exists()) merge(kind, snap);
      emit();
    } catch (e) {
      console.warn(e);
    }
  }

  function applySnap(kind, snap) {
    for (const ch of snap.docChanges()) {
      // An entry that left a live query (e.g. a feed that was stopped) is fetched again, so the
      // cache never keeps an old version.
      if (ch.type === 'removed') refetch(kind, ch.doc.id);
      else merge(kind, ch.doc);
    }
    status.pending = snap.metadata.hasPendingWrites;
    status.fromCache = snap.metadata.fromCache;
    if (!snap.metadata.fromCache) {
      status.error = '';
      if (!snap.metadata.hasPendingWrites) status.lastSyncMs = Date.now();
    }
    emit();
  }

  function subscribe() {
    unsubs.forEach((u) => u());
    unsubs = [];
    windowFrom = addDays(startOfDay(Date.now()), -1);
    const opts = { includeMetadataChanges: true };
    const watch = (kind, q) => unsubs.push(onSnapshot(q, opts, (s) => applySnap(kind, s), onError));
    // Today and yesterday, live. Older days are loaded when they're opened.
    watch('feeds', query(col('feeds'), where('startMs', '>=', windowFrom)));
    watch('feeds', query(col('feeds'), where('endMs', '==', null)));
    watch('diapers', query(col('diapers'), where('timeMs', '>=', windowFrom)));
    watch('notes', query(col('notes'), where('timeMs', '>=', windowFrom)));
    watch('memos', col('memos'));
    unsubs.push(onSnapshot(journalRef(), opts, (s) => {
      cache.journal = s.exists() ? s.data() : {};
      emit();
    }, onError));
    // The last few feeds, for "time since" when nothing was logged in the last two days.
    getDocs(query(col('feeds'), orderBy('startMs', 'desc'), limit(5)))
      .then((s) => { s.docs.forEach((d) => merge('feeds', d)); emit(); })
      .catch(() => {});
  }

  function unsubscribe() {
    unsubs.forEach((u) => u());
    unsubs = [];
  }

  onAuthStateChanged(auth, (u) => {
    user = u ? { email: u.email || '' } : null;
    authKnown = true;
    loaded.clear();
    if (u) subscribe();
    else {
      unsubscribe();
      cache.clear();
    }
    authListeners.forEach((fn) => fn(user));
    emit();
  });

  function stamp(kind, id) {
    const cur = cache.get(kind, id);
    return Math.max(Date.now(), (cur?.updatedMs ?? 0) + 1);
  }

  function writeFailed(kind, id, err) {
    console.error('Write failed', kind, id, err);
    status.error = err?.code === 'permission-denied'
      ? 'A change wasn’t saved because the other phone changed it more recently.'
      : 'A change couldn’t be saved: ' + (err?.message || err);
    refetch(kind, id);
  }

  return {
    mode: 'firebase',
    get user() { return user; },
    get authKnown() { return authKnown; },
    onAuth(fn) { authListeners.add(fn); },
    onChange(fn) { listeners.add(fn); },
    signIn: (email, password) => signInWithEmailAndPassword(auth, email.trim(), password),
    signOut: () => signOut(auth),
    status: () => ({ ...status, online: navigator.onLine }),

    feedsBetween: (a, b) => cache.feedsBetween(a, b),
    diapersBetween: (a, b) => cache.diapersBetween(a, b),
    notesBetween: (a, b) => cache.notesBetween(a, b),
    memos: () => cache.memos(),
    runningFeed: () => cache.runningFeed(),
    latestFeed: () => cache.latestFeed(),
    latestDiaper: () => cache.latestDiaper(),
    feedBefore: (ms) => cache.feedBefore(ms),
    get: (kind, id) => cache.get(kind, id),
    journal: () => cache.journal || {},

    /** Keeps the live window on today and yesterday (call when the app comes back or the day changes). */
    refresh() {
      if (user && addDays(startOfDay(Date.now()), -1) !== windowFrom) subscribe();
    },

    /** Loads an older range (a past day or month) into memory: from this phone first, then the server. */
    async ensureRange(from, to) {
      if (!user || from >= windowFrom) return;
      const key = from + ':' + to;
      const queries = [
        ['feeds', query(col('feeds'), where('startMs', '>=', from), where('startMs', '<', to))],
        ['diapers', query(col('diapers'), where('timeMs', '>=', from), where('timeMs', '<', to))],
        ['notes', query(col('notes'), where('timeMs', '>=', from), where('timeMs', '<', to))],
        ['feeds', query(col('feeds'), where('startMs', '<', from), orderBy('startMs', 'desc'), limit(3))],
      ];
      if (!loaded.has(key)) {
        await Promise.all(queries.map(([kind, q]) => getDocsFromCache(q)
          .then((s) => s.docs.forEach((d) => merge(kind, d)))
          .catch(() => {})));
        emit();
      }
      await Promise.all(queries.map(([kind, q]) => getDocs(q)
        .then((s) => s.docs.forEach((d) => merge(kind, d)))
        .catch(() => {})));
      loaded.add(key);
      emit();
    },

    put(kind, obj) {
      const full = { ...obj, updatedMs: stamp(kind, obj.id), deleted: false, by: user?.email || '' };
      cache.set(kind, full);
      emit();
      const data = { ...toFields(kind, full), updatedMs: full.updatedMs, deleted: false, by: full.by, syncedAt: serverTimestamp() };
      setDoc(doc(col(kind), obj.id), data).catch((e) => writeFailed(kind, obj.id, e));
    },

    remove(kind, id) {
      const updatedMs = stamp(kind, id);
      const cur = cache.get(kind, id);
      if (cur) cache.set(kind, { ...cur, deleted: true, updatedMs });
      emit();
      setDoc(doc(col(kind), id), { deleted: true, updatedMs, by: user?.email || '', syncedAt: serverTimestamp() }, { merge: true })
        .catch((e) => writeFailed(kind, id, e));
    },

    setJournal(fields) {
      cache.journal = { ...cache.journal, ...fields };
      emit();
      setDoc(journalRef(), { ...fields, updatedMs: Date.now(), syncedAt: serverTimestamp() }, { merge: true })
        .catch((e) => onError(e));
    },
  };
}
