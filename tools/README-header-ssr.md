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

# Footer: server-side rendering (SSR)

Same idea as the header: the footer links are in the raw page HTML and the footer is usable with
JavaScript off, on desktop, tablet and mobile.

| Piece | What it does |
|---|---|
| `blocks/footer/footer.js` | `buildFooterMarkup()` loads `/footer` and builds the DOM. `setupFooterBehaviour()` only adds the click analytics. If the footer already has its sections, `decorate()` skips the build and the `/footer` request, loads the CSS of the blocks inside the footer and decorates the ones the server left undecorated. |
| `scripts/aem.js` `loadFooter` | Uses a `.footer` block that is already inside `<footer>` instead of creating one. It keeps an existing block status, so a second call (see the min note below) does not decorate the footer twice. |
| `tools/render-footer.mjs` | Runs the real footer in headless Chrome and writes the finished footer HTML (`blocks/footer/footer-ssr.html`). |
| `blocks/footer/footer-noscript.css` | Loaded from `<noscript>` in `head.html`, with `footer.css` and the CSS of the inner blocks (columns, imgwithlink, wrappercreation). |

Edge step (not in this repo), same as the header: replace the empty `<footer></footer>` of every HTML
page with the contents of `footer-ssr.html`. It starts with `<footer class="footer-wrapper"><div class="footer block">`;
keep those classes. Run `node tools/render-footer.mjs --url=<a page that shows the footer>` again whenever `/footer` changes.

Things that are different from the header:

* **Image links (app badges, social icons) are rendered undecorated on purpose.** `imgwithlink.js` picks the
  mobile or the desktop picture of the screen it runs on, so a footer rendered at desktop width would show
  the wrong pictures on phones. The render script switches that one block off, so both pictures stay in the
  page, and the visitor's browser decorates them. With JavaScript off, `footer-noscript.css` shows the right
  picture and lays the link (row 2 of the block) invisibly over it.
* **`no-script-style.css`**: its old "Footer css" rules (for sections directly inside `<footer>`) are now scoped
  to `footer:not(:has(.footer.block))`, so they do not touch the finished footer.
* **Min mode** (`<meta name="minify" content="true">`): the UAT build imports the non-min files, so the scripts are
  loaded twice and `loadFooter` runs twice. The guard in `loadFooter` makes that safe. Production has its own
  min build (imports point at `.min.js`), so check the header and footer there when porting.

Checks that were run (local, headless Chrome):

* JavaScript-built footer vs pre-rendered footer: identical DOM and screenshots at 1440, 1024 and 390 wide.
* Pre-rendered page: no `/footer` request. Click analytics fire once per click.
* JavaScript off: all footer links present (55 visible on desktop, 58 on tablet and mobile, same as with
  JavaScript on); every picture lands on the right link when clicked.
