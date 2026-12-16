/*
 * Loan Against Securities (LAS) page template.
 * Runs only on pages whose "template" metadata is "las" (see loadPage in scripts/scripts.js).
 */
export default function decorate(doc) {
  // CSS in las.css is scoped to this class
  doc.body.classList.add('las');

  // "Apply Now" buttons lower on the page take the visitor back to the first fold (the hero).
  // The hero gets the id "apply-now", so any link to #apply-now scrolls there.
  const firstFold = doc.querySelector('main .las-hero');
  if (firstFold && !doc.getElementById('apply-now')) firstFold.id = 'apply-now';

  // Apply buttons still carrying the empty placeholder link "#" are pointed at the first fold too.
  // A button that has been given a real link is left alone, and so are the other buttons.
  doc.querySelectorAll('main a[href="#"]').forEach((link) => {
    if (/^apply/i.test(link.textContent.trim())) link.setAttribute('href', '#apply-now');
  });

  // Authorable buttons: the "Explore Loan Against..." links on the cards, "View all Interest Rates
  // and Charges" and "Check Your Eligibility". A button whose link is still empty (nothing, "#",
  // or a #name that is not on the page) is hidden, so the page has no dead links. As soon as an
  // author adds a real link, the button shows. In the editor everything stays visible.
  if (doc.querySelector('[data-aue-resource]')) return;
  const buttons = '.las-cards li a, .las-rates a, .las-eligibility a';
  doc.querySelectorAll(buttons).forEach((link) => {
    const href = (link.getAttribute('href') || '').trim();
    const isDeadAnchor = href.startsWith('#') && !doc.getElementById(href.slice(1));
    if (href && !isDeadAnchor) return;
    // Hide the link and any wrapper (paragraph, row) that holds nothing but this link
    let hide = link;
    const text = link.textContent.trim();
    while (hide.parentElement && !hide.parentElement.matches('.block, main')
      && hide.parentElement.textContent.trim() === text) hide = hide.parentElement;
    hide.hidden = true;
  });
}
