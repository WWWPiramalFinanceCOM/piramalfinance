import { footerInteraction } from '../../dl.js';
import {
  getMetadata, loadBlocks, loadCSS, getExtension,
} from '../../scripts/aem.js';
import { decorateMain, targetObject } from '../../scripts/scripts.js';
import { loadFragment } from '../fragment/fragment.js';

/**
 * MARKUP step: loads the footer content and builds the final footer DOM (no listeners).
 * Everything here is the same for every visitor, so the result can be produced on the server.
 * @param {Element} block The footer block element
 */
async function buildFooterMarkup(block) {
  // load footer as fragment
  const footerMeta = getMetadata('footer');
  const footerPath = footerMeta ? new URL(footerMeta, window.location).pathname : '/footer';
  const footerElement = block.parentElement;
  const inlined = footerElement.firstElementChild !== block;
  let fragment;

  if (inlined) {
    fragment = document.createElement('main');
    while (footerElement.firstElementChild && footerElement.firstElementChild !== block) {
      fragment.appendChild(footerElement.firstElementChild);
    }
    
    decorateMain(fragment);
    await loadBlocks(fragment);
  } else {
    fragment = await loadFragment(footerPath);
  }

  // decorate footer DOM
  block.textContent = '';
  const footer = document.createElement('div');
  while (fragment.firstElementChild) footer.append(fragment.firstElementChild);

  block.append(footer);

  // Fix WCAG 1.3.1: Convert section titles from p to h2 for proper heading structure
  // Convert "Follow us on" and other footer section titles to headings
  block.querySelectorAll('.footer-follow-us-wrapper .default-content-wrapper > p:first-child').forEach((p) => {
    const h2 = document.createElement('h2');
    h2.className = p.className;
    h2.innerHTML = p.innerHTML;
    Array.from(p.attributes).forEach((attr) => {
      h2.setAttribute(attr.name, attr.value);
    });
    p.parentNode.replaceChild(h2, p);
  });

  // Convert footer-section-second column headers to h2 for accessibility
  block.querySelectorAll('.footer-section-second .columns > div > div > ul > li > p:first-child').forEach((p) => {
    // Only convert if it's a section header (has sibling ul)
    const siblingUl = p.nextElementSibling;
    if (siblingUl && siblingUl.tagName === 'UL') {
      const h2 = document.createElement('h2');
      h2.className = p.className;
      h2.innerHTML = p.innerHTML;
      Array.from(p.attributes).forEach((attr) => {
        h2.setAttribute(attr.name, attr.value);
      });
      p.parentNode.replaceChild(h2, p);
    }
  });

  // Fix WCAG 1.3.1: Remove unnecessary list semantics from footer section headings
  // The outer <ul> in footer-section-second wraps columns, not actual list content
  block.querySelectorAll('.footer-section-second .columns > div > div > ul').forEach((ul) => {
    // Add role="presentation" to outer UL (layout container, not semantic list)
    ul.setAttribute('role', 'presentation');
    // Direct child LIs are also presentational
    ul.querySelectorAll(':scope > li').forEach((li) => {
      li.setAttribute('role', 'presentation');
    });
  });
}

/**
 * BEHAVIOUR step: click analytics and the sticky-button spacing. Only listeners, no markup.
 * @param {Element} block The footer block element
 */
function setupFooterBehaviour(block) {
  try {
    block.querySelectorAll('li,p,h2').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('.footer-section-first') || e.target.closest('.footer-section-second')) {
          // console.log("click_text :: ", e.target.innerText);
          // console.log("menu_category :: ", e.target.closest("ul")?.closest("li")?.querySelector("p")?.innerText);
          try {
            const click_text = e.target.innerText;
            const menu_category = e.target.closest('ul')?.closest('li')?.querySelector(':is(p, h2)')?.innerText;
            footerInteraction(click_text, menu_category, null, targetObject.pageName);
          } catch (error) {
            console.warn(error);
          }
        }
        // Only links have an href. A click on plain text (h2, p, li) stops here, as it did
        // before, but without the console error.
        if (!e.target.href) return false;
        if (e.target.href.includes('/modals/')) {
          return false;
        }
        e.stopPropagation();
      });
    });

    if (block.closest('body')?.querySelector('.mobile-sticky-button')) {
      block.querySelector('.footer-last-wrapper').classList.add('padding-bottom-footer');
    }
  } catch (error) {
    console.warn(error);
  }
}

/**
 * A footer from the server already holds its inner blocks (columns, imgwithlink, ...).
 *  - their CSS is loaded here, because blocks that are already decorated are skipped by loadBlock
 *  - blocks the server left undecorated (image links choose the mobile or desktop picture, so they
 *    must be decorated in the visitor's browser) are decorated now
 * @param {Element} block The footer block element
 */
async function loadInnerBlocks(block) {
  const names = new Set([...block.querySelectorAll('.block')].map((inner) => inner.dataset.blockName));
  await Promise.all([...names].map((name) => loadCSS(`${window.hlx.codeBasePath}/blocks/${name}/${name}${getExtension('css')}`)));
  await loadBlocks(block);
}

/**
 * loads and decorates the footer
 * @param {Element} block The footer block element
 */
export default async function decorate(block) {
  // a footer that is already in the page (rendered on the server) only needs its behaviour:
  // no /footer request and no rebuild
  if (block.querySelector('.section')) {
    await loadInnerBlocks(block);
  } else {
    await buildFooterMarkup(block);
  }
  setupFooterBehaviour(block);
}
