import { firebaseConfig, JOURNAL_ID } from './config.js';
import { startApp } from './app.js';
import { createDemoStore } from './store-demo.js';
import { createFirebaseStore } from './store-firebase.js';
import { notConfigured } from './views.js';

/* global __BUILD__ */
const build = typeof __BUILD__ !== 'undefined' ? __BUILD__ : 'dev';
const demo = new URLSearchParams(location.search).has('demo');

if (demo) {
  startApp(createDemoStore(), { build });
} else if (!firebaseConfig) {
  document.getElementById('app').innerHTML = `<main class="screen">${notConfigured()}</main>`;
} else {
  startApp(createFirebaseStore(firebaseConfig, JOURNAL_ID), { build });
}

// Lets the app open without a connection (the journal itself is cached by Firebase).
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
