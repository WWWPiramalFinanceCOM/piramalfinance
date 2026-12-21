/*
 * Builds the generated part of blocks/header/header-noscript.css.
 *
 * With JavaScript on, header.js opens a menu by setting aria-expanded="true" on it.
 * With JavaScript off nothing sets that attribute, so this script copies every "open"
 * rule of header.css and swaps the attribute for something CSS can do alone:
 *   - a menu list item (li) opens on :hover or :focus-within
 *   - the whole nav (mobile menu) opens when the hidden checkbox .nav-toggle is checked
 * The copies keep their media query, so desktop, tablet and mobile look the same as with JavaScript.
 *
 * Run after changing the "open" rules in header.css:  node tools/build-header-noscript.mjs
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const cssDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'blocks', 'header');
const source = fs.readFileSync(path.join(cssDir, 'header.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

// Splits CSS into [media queries, selector list, declarations] (one level of @media is enough here)
function parseRules(text, media = []) {
  const rules = [];
  let pos = 0;
  while (pos < text.length) {
    const open = text.indexOf('{', pos);
    if (open === -1) break;
    const head = text.slice(pos, open).trim();
    let depth = 1;
    let end = open + 1;
    while (depth && end < text.length) {
      if (text[end] === '{') depth += 1;
      if (text[end] === '}') depth -= 1;
      end += 1;
    }
    const body = text.slice(open + 1, end - 1);
    if (head.startsWith('@media')) rules.push(...parseRules(body, [...media, head.replace(/\s+/g, ' ')]));
    else if (!head.startsWith('@')) rules.push({ media, selectors: head.split(',').map((s) => s.trim()), body: body.trim() });
    pos = end;
  }
  return rules;
}

// :where() adds no specificity, :not(#x) puts back the weight the attribute selector had
const KEEP_WEIGHT = ':not(#x)';
const OPEN_ITEM = ':is(:hover, :focus-within)';
const OPEN_NAV = `:where(:has(.nav-toggle:checked))${KEEP_WEIGHT}`;
const OPEN_SECTIONS = `:where(:has(> .default-content-wrapper > ul > li:is(:hover, :focus-within)))${KEEP_WEIGHT}`;

function toNoScript(selector) {
  if (!selector.includes('[aria-expanded="true"]')) return null;
  if (selector.includes('.nav-brand')) return null; // mobile menu rows are handled by hand (always open)
  const changed = selector
    // a list item that is open
    .replace(/(li(?:\.[\w-]+)*)\[aria-expanded="true"\]/g, `$1${OPEN_ITEM}`)
    // the whole nav
    .replace(/nav#nav\[aria-expanded="true"\]/g, `nav#nav${OPEN_NAV}`)
    .replace(/#nav\[aria-expanded="true"\]/g, `#nav${OPEN_NAV}`)
    // the sections wrapper, open while one of its items is hovered
    .replace(/\.nav-sections\[aria-expanded="true"\]/g, `.nav-sections${OPEN_SECTIONS}`);
  return changed.includes('[aria-expanded="true"]') ? null : changed;
}

const out = [];
parseRules(source).forEach(({ media, selectors, body }) => {
  const converted = selectors.map(toNoScript).filter(Boolean);
  if (!converted.length) return;
  const rule = `${converted.join(',\n')} {\n  ${body.replace(/\n\s*/g, '\n  ')}\n}`;
  out.push(media.reduce((inner, m) => `${m} {\n${inner.replace(/^/gm, '  ')}\n}`, rule));
});

const START = '/* GENERATED-START (node tools/build-header-noscript.mjs) */';
const END = '/* GENERATED-END */';
const file = path.join(cssDir, 'header-noscript.css');
const current = fs.readFileSync(file, 'utf8');
const head = current.includes(START) ? current.slice(0, current.indexOf(START)) : `${current.trimEnd()}\n\n`;
const tail = current.includes(END) ? current.slice(current.indexOf(END) + END.length) : '\n';
fs.writeFileSync(file, `${head}${START}\n${out.join('\n\n')}\n${END}${tail}`);
console.log(`header-noscript.css: ${out.length} generated rules`);
