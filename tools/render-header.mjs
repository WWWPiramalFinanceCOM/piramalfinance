/*
 * Pre-renders the header: the finished header HTML, as it is after header.js has run,
 * cleaned of everything that only exists while JavaScript is running.
 *
 * The result (blocks/header/header-ssr.html) is what the server / edge puts into the empty
 * <header></header> of every page, so the menu links are in the page source and the header works
 * with JavaScript off. header.js sees the header is already there and only adds behaviour.
 *
 * It runs the real header code in headless Chrome, so the output is always exactly what the
 * browser would build; there is no second copy of the header logic to keep in step.
 *
 * Usage (needs: npm i --no-save puppeteer-core, and Chrome):
 *   node tools/render-header.mjs [--url=<page that shows the header>] [--out=<file>]
 *   CHROME_PATH=/path/to/chrome overrides the default Chrome location.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import puppeteer from 'puppeteer-core';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const url = args.url || 'https://main--piramalfinance--wwwpiramalfinancecom.aem.page/';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(args.out || path.join(root, 'blocks', 'header', 'header-ssr.html'));
const chrome = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const browser = await puppeteer.launch({ executablePath: chrome, headless: 'new' });
try {
  const page = await browser.newPage();
  // desktop width: header.js then builds the desktop menu markup (tabindex, roles) the CSS expects
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(url, { waitUntil: 'networkidle2' });
  await page.waitForSelector('header nav#nav .nav-brand .desk-dp-none', { timeout: 30000 });

  const html = await page.evaluate(() => {
    const header = document.querySelector('header').cloneNode(true);
    header.className = 'header-wrapper primary';
    const block = header.querySelector(':scope > .header');
    // the block is "initialized" by header.js on load, not by the server
    block.className = 'header block';
    ['data-block-status', 'data-block-name'].forEach((a) => block.removeAttribute(a));
    // everything that is only the state of this page visit
    header.querySelectorAll('[aria-expanded="true"]').forEach((e) => e.setAttribute('aria-expanded', 'false'));
    header.querySelectorAll('.navlist-dropdown').forEach((e) => e.classList.remove('navlist-dropdown'));
    header.querySelectorAll('.breadcrumbs').forEach((e) => e.remove()); // depends on the page
    header.querySelectorAll('[style]').forEach((e) => {
      e.style.removeProperty('max-height');
      if (!e.getAttribute('style').trim()) e.removeAttribute('style');
    });
    return header.outerHTML;
  });
  const origin = new URL(url).origin;
  fs.writeFileSync(out, `${html.replaceAll(origin, '')}\n`);
  console.log(`wrote ${path.relative(root, out)} (${html.length} characters, ${(html.match(/<a /g) || []).length} links)`);
} finally {
  await browser.close();
}
