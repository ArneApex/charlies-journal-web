// The app itself: which screen is showing, what each button does, the sheets and the Undo bar.

import * as V from './views.js';
import { derive, initSheet, pastDay, readSheet, sheetHtml } from './sheets.js';
import {
  activeDiaper, addDays, addMonths, canContinue, continued, currentSide, dayText, diaperLabel,
  durationMs, Fmt, isBottle, leftNow, newFeed, otherSide, rightNow, startOfDay, startOfMonth, stopped, switchTo, uuid,
} from './logic.js';

const SINCE_KEY = 'cj-since';

export function startApp(store, { build }) {
  const appEl = document.getElementById('app');
  const sheetRoot = document.getElementById('sheet-root');
  const toastRoot = document.getElementById('toast-root');

  const ui = {
    tab: 'today',
    day: null, // a day opened from the calendar (start of day, ms)
    month: startOfMonth(Date.now()),
    showDone: false,
    sheet: null,
    menu: false, // the + menu on Today
    signin: { email: '', password: '', error: '', busy: false },
  };
  const scrollPos = {};
  let lastMinute = -1;
  let frame = 0;

  const fromEnd = () => localStorage.getItem(SINCE_KEY) !== 'start';
  const ctx = () => ({ store, now: Date.now(), fromEnd: fromEnd(), build, menu: ui.menu });

  // The time column in the lists: as wide as "00:00 – 00:00" in this phone's font and text size,
  // so a feed's end time always fits and the rows still line up.
  function sizeTimeColumn() {
    const probe = document.createElement('span');
    probe.className = 'tm';
    probe.style.cssText = 'position:absolute;visibility:hidden;width:auto';
    probe.textContent = '00:00 – 00:00';
    document.body.appendChild(probe);
    const width = Math.ceil(probe.getBoundingClientRect().width) + 3;
    probe.remove();
    if (width > 40) document.documentElement.style.setProperty('--tmw', `${width}px`);
  }
  sizeTimeColumn();
  document.fonts?.ready?.then(sizeTimeColumn);

  // ---------- Rendering ----------

  function render() {
    frame = 0;
    const c = ctx();
    lastMinute = Math.floor(c.now / 60000);
    if (!store.user) {
      appEl.dataset.screen = 'signin';
      appEl.innerHTML = `<main class="screen">${store.authKnown ? V.signIn(ui.signin) : '<div class="signin"><p class="muted">Loading…</p></div>'}</main>`;
      return;
    }
    const oldMain = appEl.querySelector('.screen');
    if (oldMain && appEl.dataset.screen) scrollPos[appEl.dataset.screen] = oldMain.scrollTop;
    const key = ui.day != null ? 'day' : ui.tab;
    let body;
    let panel = '';
    if (ui.day != null) body = V.day(c, ui.day);
    else if (ui.tab === 'today') {
      body = V.today(c);
      panel = V.panel(c);
    } else if (ui.tab === 'calendar') body = V.calendar(c, ui.month);
    else if (ui.tab === 'notes') body = V.notes(c, ui.showDone);
    else body = V.more(c);
    appEl.dataset.screen = key;
    appEl.innerHTML = `<main class="screen">${body}</main>${panel}<nav class="tabs">${V.tabs(ui.day != null ? 'calendar' : ui.tab)}</nav>`;
    appEl.querySelector('.screen').scrollTop = scrollPos[key] || 0;
  }

  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(render);
  };
  store.onChange(schedule);
  store.onAuth(() => {
    ui.sheet = null;
    renderSheet();
    schedule();
  });

  // The running timer ticks every second; everything else is redrawn once a minute.
  setInterval(() => {
    if (document.hidden) return;
    const now = Date.now();
    if (Math.floor(now / 60000) !== lastMinute) {
      store.refresh();
      render();
      return;
    }
    const running = store.runningFeed();
    if (!running) return;
    const clock = appEl.querySelector('[data-live=clock]');
    if (clock) clock.textContent = Fmt.clock(durationMs(running, now));
    const l = leftNow(running, now);
    const r = rightNow(running, now);
    const set = (name, fn) => {
      const el = appEl.querySelector(`[data-live=${name}]`);
      if (el) fn(el);
    };
    set('left', (el) => { el.textContent = V.sideTime(l); });
    set('right', (el) => { el.textContent = V.sideTime(r); });
    set('lbar', (el) => { el.style.flex = l; el.classList.toggle('zero', !l); });
    set('rbar', (el) => { el.style.flex = r; el.classList.toggle('zero', !r); });
  }, 1000);

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      store.refresh();
      render();
    }
  });

  // ---------- Undo bar ----------

  let toastTimer = 0;
  let undoFn = null;
  function toast(text, action, onAction) {
    undoFn = onAction || null;
    toastRoot.innerHTML = `<div class="toast" role="status"><span>${V.esc(text)}</span>`
      + (action ? `<button data-act="undo">${V.esc(action)}</button>` : '') + '</div>';
    requestAnimationFrame(() => toastRoot.classList.add('show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, 4500);
  }
  function hideToast() {
    toastRoot.classList.remove('show');
    undoFn = null;
    clearTimeout(toastTimer);
  }

  // ---------- Sheets ----------

  function openSheet(kind, original, dayMs) {
    ui.sheet = initSheet(kind, original, dayMs, Date.now(), store.latestBottle()?.bottleMl ?? 0);
    renderSheet(true);
  }

  function renderSheet(opening = false) {
    if (!ui.sheet) {
      sheetRoot.innerHTML = '';
      sheetRoot.classList.remove('open');
      return;
    }
    const oldScroll = sheetRoot.querySelector('.sheet')?.scrollTop || 0;
    sheetRoot.innerHTML = sheetHtml(ui.sheet);
    sheetRoot.classList.add('open');
    const sheet = sheetRoot.querySelector('.sheet');
    if (opening) sheet.classList.add('anim');
    else sheet.scrollTop = oldScroll;
    updateDerived();
  }

  function updateDerived() {
    const s = ui.sheet;
    if (!s) return;
    const d = derive(s);
    const info = sheetRoot.querySelector('[data-derived=info]');
    if (info) info.textContent = d.info || '';
    const problem = sheetRoot.querySelector('[data-derived=problem]');
    if (problem) problem.textContent = d.problem || '';
    const save = sheetRoot.querySelector('[data-act=sheet-save]');
    if (save) save.disabled = !!d.problem || !!d.empty || !d.result;
  }

  function closeSheet() {
    ui.sheet = null;
    renderSheet();
  }

  function saveSheet() {
    const s = ui.sheet;
    const form = sheetRoot.querySelector('form');
    if (!s || !form) return;
    readSheet(s, form);
    const d = derive(s);
    if (d.problem || d.empty || !d.result) return;
    store.put(s.storeKind || s.kind, d.result);
    closeSheet();
  }

  function deleteFromSheet() {
    const s = ui.sheet;
    if (!s?.original) return;
    const original = s.original;
    const kind = s.storeKind || s.kind;
    store.remove(kind, original.id);
    closeSheet();
    toast('Deleted', 'Undo', () => store.put(kind, original));
  }

  // Keeps a sheet above the keyboard.
  if (window.visualViewport) {
    const vv = window.visualViewport;
    const onResize = () => {
      const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      document.documentElement.style.setProperty('--kb', kb + 'px');
    };
    vv.addEventListener('resize', onResize);
    vv.addEventListener('scroll', onResize);
  }

  // ---------- Actions ----------

  const A = {
    tab(t) {
      if (ui.tab === t && ui.day == null) scrollPos[t] = 0;
      if (ui.tab !== t || ui.day != null) hideToast();
      ui.tab = t;
      ui.day = null;
      if (t === 'calendar') store.ensureRange(ui.month, addMonths(ui.month, 1));
      render();
    },

    start(side) {
      const now = Date.now();
      const running = store.runningFeed();
      if (running) {
        if (currentSide(running) !== side) store.put('feeds', switchTo(running, side, now));
        return;
      }
      // Within 10 minutes of a stop, starting again continues the same feed.
      const last = store.latestFeed();
      if (last && canContinue(last, now)) {
        store.put('feeds', continued(last, side, now));
        toast(`Continuing the ${Fmt.time(last.startMs)} feed`, 'Undo', () => {
          const cur = store.runningFeed();
          if (cur && cur.id === last.id) store.put('feeds', last);
        });
        return;
      }
      store.put('feeds', newFeed(side, now));
    },

    switch() {
      const running = store.runningFeed();
      if (!running) return;
      const cur = currentSide(running);
      store.put('feeds', switchTo(running, cur ? otherSide(cur) : 'L', Date.now()));
    },

    stop() {
      const running = store.runningFeed();
      if (!running) return;
      const now = Date.now();
      const done = stopped(running, now);
      store.put('feeds', done);
      toast(`Feed saved · ${Fmt.dur(durationMs(done, now))}`, 'Undo', () => {
        const cur = store.runningFeed();
        if (!cur || cur.id === running.id) store.put('feeds', running);
      });
    },

    diaper(which) {
      const now = Date.now();
      const kind = which === 'poop' ? 'poop' : 'pee';
      // Pee and Poop work like switches on the diaper of the last 15 minutes: tapping the other one
      // adds it (one diaper with both), tapping a lit one takes it off again, and taking off the
      // last one removes the diaper. With no diaper in the last 15 minutes, a tap logs a new one.
      const cur = activeDiaper(store.latestDiaper(), now);
      if (!cur) {
        const d = { id: uuid(), timeMs: now, pee: kind === 'pee', poop: kind === 'poop', note: '' };
        store.put('diapers', d);
        toast(`${diaperLabel(d)} logged at ${Fmt.time(d.timeMs)}`, 'Undo', () => store.remove('diapers', d.id));
        return;
      }
      const next = { ...cur, [kind]: !cur[kind] };
      if (!next.pee && !next.poop) {
        store.remove('diapers', cur.id);
        toast(`${diaperLabel(cur)} at ${Fmt.time(cur.timeMs)} removed`, 'Undo', () => store.put('diapers', cur));
        return;
      }
      store.put('diapers', next);
      toast(`Changed to ${diaperLabel(next).toLowerCase()}`, 'Undo', () => store.put('diapers', cur));
    },

    'add-menu'() {
      ui.menu = !ui.menu;
      render();
    },

    add(arg) {
      const [kind, day] = arg.split(':');
      openSheet(kind, null, Number(day));
    },

    edit(arg) {
      const [kind, id] = arg.split(':');
      const o = store.get(kind, id);
      if (!o || o.deleted) return;
      openSheet(kind === 'feeds' && isBottle(o) ? 'bottle' : kind, o, startOfDay(kind === 'feeds' ? o.startMs : o.timeMs));
    },

    bottle() {
      openSheet('bottle', null, startOfDay(Date.now()));
    },

    'bottle-ml'(value) {
      const form = sheetRoot.querySelector('form');
      if (!ui.sheet || !form) return;
      readSheet(ui.sheet, form);
      ui.sheet.ml = Number(value) || 0;
      renderSheet();
    },

    'bottle-step'(delta) {
      const form = sheetRoot.querySelector('form');
      if (!ui.sheet || !form) return;
      readSheet(ui.sheet, form);
      const ml = ui.sheet.ml;
      ui.sheet.ml = ml <= 0 ? 40 : Math.min(300, Math.max(5, ml + Number(delta)));
      renderSheet();
    },

    'open-day'(ms) {
      hideToast();
      ui.day = Number(ms);
      scrollPos.day = 0;
      store.ensureRange(ui.day, addDays(ui.day, 1));
      render();
    },

    'day-back'() {
      ui.day = null;
      render();
    },

    'day-go'(n) {
      const next = addDays(ui.day, Number(n));
      if (next > startOfDay(Date.now())) return;
      ui.day = next;
      scrollPos.day = 0;
      store.ensureRange(next, addDays(next, 1));
      render();
    },

    'day-share'() {
      const from = ui.day;
      const to = addDays(from, 1);
      const text = dayText(from, store.feedsBetween(from, to), store.diapersBetween(from, to),
        store.notesBetween(from, to), store.journal().birthDate, Date.now());
      if (navigator.share) {
        navigator.share({ title: 'Charlie — ' + Fmt.longDate(from), text }).catch(() => {});
      } else {
        navigator.clipboard?.writeText(text).then(() => toast('Copied, ready to paste'));
      }
    },

    month(n) {
      ui.month = addMonths(ui.month, Number(n));
      store.ensureRange(ui.month, addMonths(ui.month, 1));
      render();
    },

    'memo-new'() {
      openSheet('memos', null, startOfDay(Date.now()));
    },

    'memo-edit'(id) {
      const m = store.get('memos', id);
      if (m && !m.deleted) openSheet('memos', m, startOfDay(Date.now()));
    },

    'memo-done'(id) {
      const m = store.get('memos', id);
      if (!m || m.deleted) return;
      const done = !m.done;
      store.put('memos', { ...m, done, doneMs: done ? Date.now() : null });
      if (done) toast('Marked as done', 'Undo', () => store.put('memos', m));
    },

    'toggle-done'() {
      ui.showDone = !ui.showDone;
      render();
    },

    since(value) {
      localStorage.setItem(SINCE_KEY, value);
      render();
    },

    signout() {
      if (confirm('Sign out on this phone? Everything stays saved in the shared journal.')) store.signOut();
    },

    'sheet-cancel': closeSheet,
    'sheet-save': saveSheet,
    'sheet-delete': deleteFromSheet,

    'sheet-side'(value) {
      const form = sheetRoot.querySelector('form');
      if (!ui.sheet || !form) return;
      readSheet(ui.sheet, form);
      ui.sheet.sides = value;
      renderSheet();
    },

    'sheet-toggle'(which) {
      const form = sheetRoot.querySelector('form');
      if (!ui.sheet || !form) return;
      readSheet(ui.sheet, form);
      ui.sheet[which] = !ui.sheet[which];
      renderSheet();
    },

    undo() {
      const fn = undoFn;
      hideToast();
      if (fn) fn();
    },
  };

  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-act]');
    if (ui.menu && el?.dataset.act !== 'add-menu') {
      ui.menu = false;
      schedule();
    }
    if (!el || el.disabled) return;
    const fn = A[el.dataset.act];
    if (fn) {
      ev.preventDefault();
      fn(el.dataset.arg);
    }
  });

  document.addEventListener('input', (ev) => {
    const form = ev.target.closest('form');
    if (form && ui.sheet && sheetRoot.contains(form)) {
      readSheet(ui.sheet, form);
      pastDay(ui.sheet, form, ev.target);
      updateDerived();
    } else if (form?.dataset.form === 'signin') {
      ui.signin.email = form.elements.email.value;
      ui.signin.password = form.elements.password.value;
    }
  });

  document.addEventListener('change', (ev) => {
    // iPhone time wheels may only report the new time when they close.
    const form = ev.target.closest('form');
    if (form && ui.sheet && sheetRoot.contains(form)) {
      readSheet(ui.sheet, form);
      pastDay(ui.sheet, form, ev.target);
      updateDerived();
      return;
    }
    const el = ev.target.closest('[data-change]');
    if (el?.dataset.change === 'birth') store.setJournal({ birthDate: el.value || null });
  });

  document.addEventListener('submit', async (ev) => {
    const form = ev.target;
    if (form.dataset.form !== 'signin') return;
    ev.preventDefault();
    const email = form.elements.email.value;
    const password = form.elements.password.value;
    ui.signin = { email, password, error: '', busy: true };
    render();
    try {
      await store.signIn(email, password);
      ui.signin = { email: '', password: '', error: '', busy: false };
    } catch (e) {
      ui.signin = { email, password, error: authMessage(e), busy: false };
    }
    render();
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && ui.sheet) closeSheet();
  });

  render();
  return { render, ui };
}

function authMessage(e) {
  switch (e?.code) {
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email':
      return 'Wrong email or password.';
    case 'auth/network-request-failed':
      return 'No internet connection. Try again when you’re online.';
    case 'auth/too-many-requests':
      return 'Too many tries. Wait a few minutes and try again.';
    case 'auth/user-disabled':
      return 'This account is turned off in Firebase.';
    default:
      return 'Couldn’t sign in' + (e?.code ? ` (${e.code})` : '') + '.';
  }
}
