# Charlie's Journal for iPhone

The web version of Charlie's Journal, for adding to an iPhone's Home Screen. It shares one
journal with the Android app through Firebase (sign-in plus Firestore); the data itself is
never in this repository.

Live at https://arneapex.github.io/charlies-journal-web/ (open it in Safari, then Share → Add to
Home Screen).

- `npm install && npm run build` builds the site into `dist/`.
- Open `dist/index.html?demo` through any local web server to try it with made-up entries.
- Every push to `main` publishes the site with GitHub Pages.
