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
  disableNetwork,
  doc,
  enableNetwork,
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
  // connected: the server has answered since the listeners started; since: when we started waiting.
  // error is about reading (cleared once the server answers); saveError stays until a save works.
  const status = { pending: false, fromCache: true, lastSyncMs: 0, error: '', saveError: '', connected: false, since: Date.now() };
  let listenFailed = false;
  let lastSubscribe = 0;
  // Changes saved on this phone that the server hasn't confirmed yet, and since when.
  let unsent = 0;
  let unsentSince = 0;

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

  // A listener that fails stops for good, so it's started again a little later (see refresh).
  function listenError(err) {
    listenFailed = true;
    status.connected = false;
    onError(err);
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
      status.connected = true;
      if (!snap.metadata.hasPendingWrites) status.lastSyncMs = Date.now();
    } else if (status.connected) {
      // Lost the connection: give it a moment before calling it a problem.
      status.connected = false;
      status.since = Date.now();
    }
    emit();
  }

  function subscribe() {
    unsubs.forEach((u) => u());
    unsubs = [];
    windowFrom = addDays(startOfDay(Date.now()), -1);
    listenFailed = false;
    lastSubscribe = Date.now();
    status.connected = false;
    status.since = Date.now();
    const opts = { includeMetadataChanges: true };
    const watch = (kind, q) => unsubs.push(onSnapshot(q, opts, (s) => applySnap(kind, s), listenError));
    // Today and yesterday, live. Older days are loaded when they're opened.
    watch('feeds', query(col('feeds'), where('startMs', '>=', windowFrom)));
    watch('feeds', query(col('feeds'), where('endMs', '==', null)));
    watch('diapers', query(col('diapers'), where('timeMs', '>=', windowFrom)));
    watch('notes', query(col('notes'), where('timeMs', '>=', windowFrom)));
    watch('memos', col('memos'));
    unsubs.push(onSnapshot(journalRef(), opts, (s) => {
      cache.journal = s.exists() ? s.data() : {};
      emit();
    }, listenError));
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

  // A refused write is normal when the other phone changed the same entry later (theirs wins).
  // If the entry isn't on the server at all, the rules are refusing this account instead.
  async function writeFailed(kind, id, err) {
    console.error('Write failed', kind, id, err);
    if (err?.code === 'permission-denied') {
      try {
        const snap = await getDoc(doc(col(kind), id));
        if (snap.exists() && !snap.metadata.fromCache) {
          merge(kind, snap);
          emit();
          return;
        }
      } catch (e) {
        console.warn(e);
      }
      status.saveError = 'This account isn’t allowed to save to the journal. Check that its email is in the Firestore rules.';
    } else {
      status.saveError = 'A change couldn’t be saved: ' + (err?.message || err);
    }
    emit();
  }

  function saved() {
    if (!status.saveError) return;
    status.saveError = '';
    emit();
  }

  /** Counts a save until the server confirms it, so the app can show when something hasn't gone out. */
  function track(promise) {
    if (unsent++ === 0) unsentSince = Date.now();
    setTimeout(emit, 2100);
    return promise.finally(() => {
      unsent -= 1;
      if (unsent === 0) unsentSince = 0;
      emit();
    });
  }

  // iOS pauses the app in the background, and its connection dies with it. Coming back after a
  // while, start a new connection at once instead of waiting for the old one to time out, so a
  // feed stopped right after opening the app reaches the other phone straight away.
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hiddenAt = Date.now();
      return;
    }
    if (user && hiddenAt && Date.now() - hiddenAt > 10000) {
      disableNetwork(db).then(() => enableNetwork(db)).catch((e) => console.warn(e));
    }
    hiddenAt = 0;
  });

  return {
    mode: 'firebase',
    get user() { return user; },
    get authKnown() { return authKnown; },
    onAuth(fn) { authListeners.add(fn); },
    onChange(fn) { listeners.add(fn); },
    signIn: (email, password) => signInWithEmailAndPassword(auth, email.trim(), password),
    signOut: () => signOut(auth),
    status: () => ({ ...status, online: navigator.onLine, unsentSince }),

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

    /**
     * Keeps the live window on today and yesterday, and restarts listeners that failed (at most
     * every two minutes). Called when the app comes back and once a minute.
     */
    refresh() {
      if (!user) return;
      const newDay = addDays(startOfDay(Date.now()), -1) !== windowFrom;
      const retry = listenFailed && Date.now() - lastSubscribe > 120000;
      if (newDay || retry) subscribe();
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
      track(setDoc(doc(col(kind), obj.id), data)).then(saved, (e) => writeFailed(kind, obj.id, e));
    },

    remove(kind, id) {
      const updatedMs = stamp(kind, id);
      const cur = cache.get(kind, id);
      if (cur) cache.set(kind, { ...cur, deleted: true, updatedMs });
      emit();
      track(setDoc(doc(col(kind), id), { deleted: true, updatedMs, by: user?.email || '', syncedAt: serverTimestamp() }, { merge: true }))
        .then(saved, (e) => writeFailed(kind, id, e));
    },

    setJournal(fields) {
      cache.journal = { ...cache.journal, ...fields };
      emit();
      setDoc(journalRef(), { ...fields, updatedMs: Date.now(), syncedAt: serverTimestamp() }, { merge: true })
        .catch((e) => onError(e));
    },
  };
}
