/*
 * Pre-renders the footer: the finished footer HTML, as it is after footer.js has run,
 * cleaned of everything that only exists while JavaScript is running.
 *
 * The result (blocks/footer/footer-ssr.html) is what the server / edge puts into the empty
 * <footer></footer> of every page, so the footer links are in the page source. footer.js sees the
 * footer is already there and only adds behaviour (click analytics).
 *
 * It runs the real footer code in headless Chrome, so the output is always exactly what the
 * browser would build; there is no second copy of the footer logic to keep in step.
 *
 * Usage (needs: npm i --no-save puppeteer-core, and Chrome):
 *   node tools/render-footer.mjs [--url=<page that shows the footer>] [--out=<file>]
 *   CHROME_PATH=/path/to/chrome overrides the default Chrome location.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import puppeteer from 'puppeteer-core';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const url = args.url || 'https://main--piramalfinance--wwwpiramalfinancecom.aem.page/';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(args.out || path.join(root, 'blocks', 'footer', 'footer-ssr.html'));
const chrome = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const browser = await puppeteer.launch({ executablePath: chrome, headless: 'new' });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  // Image links pick the mobile or the desktop picture of the screen they run on, so the server
  // must not decorate them: they stay as authored (both pictures) and the visitor's browser
  // decorates them. Everything else in the footer is the same on every screen.
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    if (/\/blocks\/imgwithlink\/imgwithlink(\.min)?\.js/.test(req.url())) {
      req.respond({ status: 200, contentType: 'text/javascript', body: 'export default function decorate() {}' });
    } else {
      req.continue();
    }
  });
  await page.goto(url, { waitUntil: 'networkidle2' });
  // the footer is built when its block is loaded and has sections inside
  await page.waitForSelector('footer .footer.block[data-block-status="loaded"] .section', { timeout: 30000 });

  const html = await page.evaluate(() => {
    const footer = document.querySelector('footer').cloneNode(true);
    footer.className = 'footer-wrapper';
    const block = footer.querySelector(':scope > .footer');
    // the block is "initialized" by footer.js on load, not by the server
    block.className = 'footer block';
    ['data-block-status', 'data-block-name'].forEach((a) => block.removeAttribute(a));
    // depends on the page (a sticky button), footer.js adds it again when needed
    footer.querySelectorAll('.padding-bottom-footer').forEach((e) => e.classList.remove('padding-bottom-footer'));
    // left undecorated on purpose (see above): the browser decorates them on load
    footer.querySelectorAll('.imgwithlink.block').forEach((e) => { e.dataset.blockStatus = 'initialized'; });
    return footer.outerHTML;
  });
  const origin = new URL(url).origin;
  fs.writeFileSync(out, `${html.replaceAll(origin, '')}\n`);
  console.log(`wrote ${path.relative(root, out)} (${html.length} characters, ${(html.match(/<a /g) || []).length} links)`);
} finally {
  await browser.close();
}
