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
}
