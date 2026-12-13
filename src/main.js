import { firebaseConfig, JOURNAL_ID } from './config.js';
import { startApp } from './app.js';
import { createDemoStore } from './store-demo.js';
import { createFirebaseStore } from './store-firebase.js';
import { notConfigured } from './views.js';

/* global __BUILD__ */
const build = typeof __BUILD__ !== 'undefined' ? __BUILD__ : 'dev';
const demo = new URLSearchParams(location.search).has('demo');

// index.html shows a message with Try again and Repair if the app hasn't opened after a while.
// It reads __cjStep to say what the app is waiting for; this takes the message away (or stops it
// from appearing) as soon as the app shows a real screen.
const appEl = document.getElementById('app');
const opened = () => appEl.querySelector('.tabs, form[data-form=signin], .signin h1');
function watchOpening() {
  const done = () => {
    window.__cjReady = true;
    document.getElementById('boot')?.remove();
  };
  if (opened()) return done();
  window.__cjStep = 'the sign-in check';
  const watcher = new MutationObserver(() => {
    if (!opened()) return;
    watcher.disconnect();
    done();
  });
  watcher.observe(appEl, { childList: true, subtree: true });
}

window.__cjStep = 'starting the app';
if (demo) {
  startApp(createDemoStore(), { build });
} else if (!firebaseConfig) {
  appEl.innerHTML = `<main class="screen">${notConfigured()}</main>`;
} else {
  startApp(createFirebaseStore(firebaseConfig, JOURNAL_ID), { build });
}
watchOpening();

// Lets the app open without a connection (the journal itself is cached by Firebase).
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
