/*
 * Loan Against Securities (LAS) page template.
 * Runs only on pages whose "template" metadata is "las" (see loadPage in scripts/scripts.js).
 */
/*
 * Structured data (JSON-LD) for search engines. It is built from the page itself, so the FAQ
 * schema always matches the FAQs shown on the page. Three things are added:
 *   - BreadcrumbList: Home > this page
 *   - LoanOrCredit: the product facts below
 *   - FAQPage: every question (Heading 3) and its answer in the FAQs block
 */
const LOAN = {
  name: 'Piramal Finance Loan Against Securities',
  alternateName: 'LAS',
  interestRateFrom: 9.75, // % per year
  minAmount: 50000, // Rs 50,000
  maxAmount: 500000000, // Rs 50 Crore
};
// The Organization is described by the site-wide JSON-LD (metadata sheet), so we point to it
const ORGANIZATION_ID = 'https://www.piramalfinance.com/#organization';

const cleanText = (element) => element.textContent.replace(/\s+/g, ' ').trim();

// Read the FAQs from the authored block: a Heading 3 is a question, what follows it is the answer
function readFaqs(doc) {
  const faqs = [];
  doc.querySelectorAll('main .las-faqs h3').forEach((heading) => {
    const answer = [];
    for (let el = heading.nextElementSibling; el && el.tagName !== 'H3'; el = el.nextElementSibling) {
      // A list is read item by item, so the words of two items never run together
      const text = el.matches('ul, ol') ? [...el.querySelectorAll('li')].map(cleanText).join(' ') : cleanText(el);
      if (text) answer.push(text);
    }
    if (cleanText(heading) && answer.length) {
      faqs.push({ '@type': 'Question', name: cleanText(heading), acceptedAnswer: { '@type': 'Answer', text: answer.join(' ') } });
    }
  });
  return faqs;
}

function addStructuredData(doc) {
  // This page's own address, taken from the canonical link so it is right on every environment
  const canonical = doc.querySelector('link[rel="canonical"]')?.href;
  const pageUrl = canonical || `${window.location.origin}${window.location.pathname}`;
  const { origin } = new URL(pageUrl);

  // The breadcrumb text on the page: the first item is Home, the last is this page
  const crumbs = [...doc.querySelectorAll('main .las-hero li')].slice(0, 3).map(cleanText);
  const homeName = crumbs[0] || 'Home';
  const pageName = (crumbs.length > 1 && crumbs[crumbs.length - 1]) || LOAN.name;

  const graph = [
    {
      '@type': 'BreadcrumbList',
      '@id': `${pageUrl}#breadcrumb`,
      itemListElement: [
        {
          '@type': 'ListItem', position: 1, name: homeName, item: `${origin}/`,
        },
        {
          '@type': 'ListItem', position: 2, name: pageName, item: pageUrl,
        },
      ],
    },
    {
      '@type': ['FinancialProduct', 'LoanOrCredit'],
      '@id': `${pageUrl}#product`,
      name: LOAN.name,
      alternateName: LOAN.alternateName,
      url: pageUrl,
      description: doc.querySelector('meta[name="description"]')?.content || undefined,
      currency: 'INR',
      provider: { '@id': ORGANIZATION_ID },
      areaServed: { '@type': 'Country', name: 'India' },
      interestRate: { '@type': 'QuantitativeValue', minValue: LOAN.interestRateFrom, unitText: 'percent per annum' },
      amount: {
        '@type': 'MonetaryAmount', currency: 'INR', minValue: LOAN.minAmount, maxValue: LOAN.maxAmount,
      },
    },
  ];

  const faqs = readFaqs(doc);
  if (faqs.length) graph.push({ '@type': 'FAQPage', '@id': `${pageUrl}#faq`, mainEntity: faqs });

  const script = doc.createElement('script');
  script.type = 'application/ld+json';
  script.textContent = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph });
  doc.head.append(script);
}

/*
 * Sticky bar for phones: "Call Me Back" (to the call-back card) and "Apply Now"
 * (to the first fold).
 * It slides in once the hero's Apply Now button has scrolled away, and slides out again while the
 * call-back card is on screen, because the form itself is then in view. CSS (las.css) shows it on
 * phones only.
 */
const STICKY_CALL_TEXT = 'Call Me Back';
const STICKY_APPLY_TEXT = 'Apply Now';

function addStickyBar(doc) {
  const cardHeading = doc.querySelector('main .las-hero h2[id]');
  if (!cardHeading) return; // no call-back card authored, so nothing to scroll to

  const bar = doc.createElement('div');
  bar.className = 'las-sticky-bar';
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'Quick actions');
  [[STICKY_CALL_TEXT, `#${cardHeading.id}`], [STICKY_APPLY_TEXT, '#apply-now']].forEach(([text, href]) => {
    const link = doc.createElement('a');
    link.href = href;
    link.textContent = text;
    bar.append(link);
  });
  doc.body.append(bar);

  // The bar shows while neither the hero's Apply Now button nor the call-back card is on screen.
  // They are looked up each time, because the hero block builds the card a little after this runs.
  const isOnScreen = (element) => {
    if (!element) return false;
    const { top, bottom } = element.getBoundingClientRect();
    return bottom > 0 && top < window.innerHeight;
  };
  let waiting = false;
  const update = () => {
    waiting = false;
    const applyButton = doc.querySelector('main .las-hero-r-primary a, main .las-hero a');
    const card = doc.querySelector('main .las-hero-card');
    bar.classList.toggle('las-sticky-bar-visible', !isOnScreen(applyButton) && !isOnScreen(card));
  };
  const onScroll = () => {
    if (waiting) return;
    waiting = true;
    window.requestAnimationFrame(update);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  window.addEventListener('load', onScroll);
  update();
}

export default function decorate(doc) {
  // CSS in las.css is scoped to this class
  doc.body.classList.add('las');

  addStructuredData(doc);
  addStickyBar(doc);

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
