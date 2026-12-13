// The Firebase project both phones share (Project settings → Your apps → Web app).
// These values are not secret: access is decided by the sign-in and the Firestore rules.
export const firebaseConfig = {
  apiKey: 'AIzaSyDVl1ZWF1qY58GwIkTFQEMqLMqDvmGj54Y',
  authDomain: 'charlies-journal.firebaseapp.com',
  projectId: 'charlies-journal',
  storageBucket: 'charlies-journal.firebasestorage.app',
  messagingSenderId: '941048612280',
  appId: '1:941048612280:web:08156530f89a8b762fbb4d',
};

/** The journal's document id in Firestore; the Android app uses the same one. */
export const JOURNAL_ID = 'charlie';
