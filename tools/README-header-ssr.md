# Header: server-side rendering (SSR)

Goal: the header links are in the raw page HTML (view-source / curl), and the header works with
JavaScript off, on desktop, tablet and mobile.

## How it fits together

| Piece | What it does |
|---|---|
| `blocks/header/header.js` | `buildHeaderMarkup()` builds the whole header (logo, desktop menu, mobile menu, Login, hamburger). `decorate()` only adds behaviour (hover, click, analytics). If `nav#nav` is already in the page, the build is skipped and `/nav` is not fetched. |
| `scripts/aem.js` `loadHeader` | Uses a `.header` block that is already inside `<header>` instead of creating one. |
| `tools/render-header.mjs` | Runs the real header in headless Chrome and writes the finished header HTML (`blocks/header/header-ssr.html`). Same code as the browser, so the output cannot drift. |
| `blocks/header/header-noscript.css` | Loaded from `<noscript>` in `head.html`. Menus open on hover / keyboard focus (desktop) or with the hidden checkbox (mobile, tablet). |
| `tools/build-header-noscript.mjs` | Regenerates the "open" rules in `header-noscript.css` from `header.css`. Run it after changing any `aria-expanded="true"` rule in `header.css`. |

## Making the page source contain the header (edge step, not in this repo)

1. Generate the fragment: `node tools/render-header.mjs --url=<a page that shows the header>`
   (needs `npm i --no-save puppeteer-core` and Chrome). Run it again whenever `/nav` changes.
2. At the edge (Fastly / Indusface), replace the empty `<header></header>` of every HTML page with the
   contents of that file. It is one string replacement, nothing is computed at request time.
3. The fragment starts with `<header class="header-wrapper primary"><div class="header block">`.
   Those classes must stay: without them the header is hidden or unstyled when JavaScript is off.

Page specific parts are left out on purpose and are added by `header.js` when it runs:
breadcrumbs, and the `active` tab in the tools bar (`category-type` metadata).

## Checks that were run (local, headless Chrome)

* JavaScript-built header vs pre-rendered header after `header.js` ran: identical DOM, desktop and mobile.
* Pre-rendered page: no `/nav` request.
* JavaScript off: desktop hover and Tab key open every menu; mobile and tablet checkbox opens the menu
  with all 85 links reachable.
