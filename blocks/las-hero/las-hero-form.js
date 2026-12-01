/*
 * LAS hero call-back form ("Get a call back from a loan expert").
 *
 * Four screens inside the hero card, shown one at a time:
 *   1. contact   - name, mobile number, consent tick, "Get OTP"
 *   2. otp       - four OTP boxes, "Resend OTP", "Verify OTP", "Change mobile number"
 *   3. details   - PAN, investment type, amounts, state, city, "Request a Call Back"
 *   4. thanks    - thank-you message and "Start again"
 *
 * The OTP calls (send, resend, verify) use the same site APIs as the apply loan form
 * (blocks/applyloanform). Saving the lead is NOT connected yet: see saveLead() below.
 * The form is built only when JavaScript runs. The card heading, text and fallback button
 * stay in the page HTML, so the page still works with JavaScript off.
 */

// Name the OTP service knows this product by. It is the same value the site's apply loan form
// sends for Loan Against Securities. The brand has been asked to confirm it.
const PRODUCT_NAME = 'Loan Against Security';
const SOURCE = 'Leadform';
const RESEND_SECONDS = 30;
// The OTP service sends a 4-digit code (the site's apply loan form also uses 4 digits)
const OTP_LENGTH = 4;

const STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat',
  'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh',
  'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan',
  'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
  'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry',
];

const INVESTMENT_TYPES = ['Mutual funds', 'Shares'];

const CONSENT_TEXT = 'I authorise Piramal Finance to contact me about this application by call, '
  + 'SMS, email or WhatsApp.';

/* ---------- small helpers ---------- */

// Creates an element: el('input', { type: 'text', class: 'x' }, 'child text or node')
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
  children.forEach((child) => node.append(child));
  return node;
}

// A label + input (or select) pair with an empty error line under it
function field(id, labelText, control) {
  control.id = id;
  control.setAttribute('aria-describedby', `${id}-error`);
  return el(
    'div',
    { class: 'las-form-field' },
    el('label', { for: id }, labelText),
    control,
    el('p', { class: 'las-form-error', id: `${id}-error`, role: 'alert' }),
  );
}

function showError(control, message) {
  const error = document.getElementById(`${control.id}-error`);
  if (error) error.textContent = message;
  control.setAttribute('aria-invalid', message ? 'true' : 'false');
  return !message;
}

/* ---------- checks on what the visitor typed ---------- */

const isName = (value) => /^[A-Za-z][A-Za-z .'-]{1,59}$/.test(value.trim());
const isMobile = (value) => /^[6-9]\d{9}$/.test(value);
const isPan = (value) => /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(value);
const isAmount = (value) => /^\d+$/.test(value) && Number(value) > 0;

/* ---------- OTP calls (same APIs as the apply loan form) ---------- */

// Loads the shared OTP helpers only when the visitor first asks for an OTP
async function loadOtpApi() {
  const [urls, api] = await Promise.all([
    import('../applyloanform/loanformapiurls.js'),
    import('../applyloanform/loanformapi.js'),
  ]);
  return { urls, getAccessToken: api.getAccessToken };
}

async function post(url, token, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  return response.json();
}

const authIdOf = (json) => json?.authUniqueId || json?.AuthUniqueId;

async function sendOtp(mobile) {
  const { urls, getAccessToken } = await loadOtpApi();
  const token = await getAccessToken();
  const json = await post(urls.generateOTPURL, token, {
    mobileno: mobile, source: SOURCE, productName: PRODUCT_NAME,
  });
  const authId = authIdOf(json);
  if (!authId) throw new Error('OTP was not sent');
  sessionStorage.setItem('otpAuthId', authId);
}

async function resendOtp() {
  const { urls, getAccessToken } = await loadOtpApi();
  const token = await getAccessToken();
  const json = await post(urls.resendOTPUrl, token, {
    authUniqueId: sessionStorage.getItem('otpAuthId'), source: SOURCE,
  });
  const authId = authIdOf(json);
  if (!authId) throw new Error('OTP was not resent');
  sessionStorage.setItem('otpAuthId', authId);
}

// Returns true when the code is right
async function verifyOtp(code) {
  const { urls, getAccessToken } = await loadOtpApi();
  const token = await getAccessToken();
  const json = await post(urls.verifyOTPURL, token, {
    authUniqueId: sessionStorage.getItem('otpAuthId'), source: 'External', otp: code,
  });
  return Number(json?.returnResponse?.StatusCode) === 100;
}

/*
 * PLACEHOLDER: the lead is NOT saved yet.
 * The existing lead API was built for the general loan form, and we do not yet know if it accepts
 * PAN, investment type, investment amount, state and city. When the API owner confirms the field
 * names, send `data` here (the name, mobile number and the details from screen 3).
 */
async function saveLead(data) {
  // eslint-disable-next-line no-console
  console.info('LAS call-back form: lead not saved yet (placeholder)', Object.keys(data));
}

/* ---------- the four screens ---------- */

function buildContactScreen(go, state) {
  const name = el('input', {
    type: 'text', autocomplete: 'name', placeholder: 'Enter your full name (as per PAN)',
  });
  const mobile = el('input', {
    type: 'tel',
    inputmode: 'numeric',
    maxlength: '10',
    autocomplete: 'tel-national',
    placeholder: 'Enter 10-digit mobile number',
  });
  const consent = el('input', { type: 'checkbox', id: 'las-form-consent', checked: '' });
  const consentError = el('p', { class: 'las-form-error', role: 'alert' });
  const button = el('button', { type: 'submit', class: 'las-form-button' }, 'Get OTP');
  const message = el('p', { class: 'las-form-error las-form-submit-error', role: 'alert' });

  // The mobile box accepts digits only
  mobile.addEventListener('input', () => { mobile.value = mobile.value.replace(/\D/g, ''); });

  const form = el(
    'form',
    { class: 'las-form-screen', novalidate: '' },
    field('las-form-name', 'Name', name),
    field('las-form-mobile', 'Mobile Number', mobile),
    el(
      'div',
      { class: 'las-form-consent' },
      consent,
      el('label', { for: 'las-form-consent' }, CONSENT_TEXT),
    ),
    consentError,
    button,
    message,
  );

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    message.textContent = '';
    const nameOk = showError(name, isName(name.value) ? '' : 'Please enter your full name.');
    const mobileOk = showError(
      mobile,
      isMobile(mobile.value) ? '' : 'Please enter a valid 10-digit mobile number.',
    );
    consentError.textContent = consent.checked ? '' : 'Please accept to continue.';
    if (!nameOk || !mobileOk || !consent.checked) return;

    button.disabled = true;
    try {
      await sendOtp(mobile.value);
      state.name = name.value.trim();
      state.mobile = mobile.value;
      go('otp');
    } catch (error) {
      message.textContent = 'We could not send the OTP. Please try again.';
    }
    button.disabled = false;
  });

  form.addEventListener('show', () => {
    name.value = state.name || '';
    mobile.value = state.mobile || '';
  });
  return form;
}

function buildOtpScreen(go) {
  const boxes = Array.from({ length: OTP_LENGTH }, (_, index) => el('input', {
    type: 'text',
    inputmode: 'numeric',
    maxlength: '1',
    autocomplete: index === 0 ? 'one-time-code' : 'off',
    'aria-label': `OTP digit ${index + 1}`,
  }));
  const resend = el('button', { type: 'button', class: 'las-form-link' }, 'Resend OTP');
  const verify = el('button', { type: 'submit', class: 'las-form-button' }, 'Verify OTP');
  const change = el('button', { type: 'button', class: 'las-form-text-button' }, 'Change mobile number');
  const message = el('p', { class: 'las-form-error las-form-submit-error', role: 'alert' });
  let timer;

  // Resend is switched off for a few seconds after each OTP, with a visible countdown
  const startCountdown = () => {
    let left = RESEND_SECONDS;
    resend.disabled = true;
    clearInterval(timer);
    timer = setInterval(() => {
      left -= 1;
      resend.textContent = left > 0 ? `Resend OTP in ${left}s` : 'Resend OTP';
      if (left <= 0) {
        clearInterval(timer);
        resend.disabled = false;
      }
    }, 1000);
    resend.textContent = `Resend OTP in ${left}s`;
  };

  boxes.forEach((box, index) => {
    box.addEventListener('input', () => {
      box.value = box.value.replace(/\D/g, '').slice(-1);
      if (box.value && boxes[index + 1]) boxes[index + 1].focus();
    });
    box.addEventListener('keydown', (event) => {
      if (event.key === 'Backspace' && !box.value && boxes[index - 1]) boxes[index - 1].focus();
    });
    // Pasting a full code fills all the boxes
    box.addEventListener('paste', (event) => {
      const digits = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LENGTH);
      if (!digits) return;
      event.preventDefault();
      boxes.forEach((item, i) => { item.value = digits[i] || ''; });
      boxes[Math.min(digits.length, OTP_LENGTH - 1)].focus();
    });
  });

  const form = el(
    'form',
    { class: 'las-form-screen', novalidate: '' },
    el('div', { class: 'las-form-otp', role: 'group', 'aria-label': 'One-time password' }, ...boxes),
    el('div', { class: 'las-form-otp-help' }, el('span', {}, 'Didn’t get it?'), resend),
    message,
    verify,
    change,
  );

  resend.addEventListener('click', async () => {
    message.textContent = '';
    resend.disabled = true;
    try {
      await resendOtp();
      startCountdown();
    } catch (error) {
      message.textContent = 'We could not resend the OTP. Please try again.';
      resend.disabled = false;
    }
  });

  change.addEventListener('click', () => go('contact'));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    message.textContent = '';
    const code = boxes.map((box) => box.value).join('');
    if (code.length < OTP_LENGTH) {
      message.textContent = `Please enter the ${OTP_LENGTH}-digit OTP.`;
      return;
    }
    verify.disabled = true;
    try {
      if (await verifyOtp(code)) go('details');
      else message.textContent = 'That OTP is not correct. Please try again.';
    } catch (error) {
      message.textContent = 'We could not verify the OTP. Please try again.';
    }
    verify.disabled = false;
  });

  form.addEventListener('show', () => {
    boxes.forEach((box) => { box.value = ''; });
    message.textContent = '';
    startCountdown();
    boxes[0].focus();
  });
  form.addEventListener('hide', () => clearInterval(timer));
  return form;
}

function buildDetailsScreen(go, state) {
  const pan = el('input', {
    type: 'text', maxlength: '10', autocapitalize: 'characters', placeholder: 'e.g. ABCDE1234F',
  });
  const amount = el('input', {
    type: 'text', inputmode: 'numeric', placeholder: 'Value (₹)',
  });
  const loan = el('input', {
    type: 'text', inputmode: 'numeric', placeholder: 'Amount (₹)',
  });
  const stateSelect = el('select', {}, el('option', { value: '' }, 'Select state'));
  STATES.forEach((item) => stateSelect.append(el('option', { value: item }, item)));
  const city = el('input', { type: 'text', autocomplete: 'address-level2', placeholder: 'Enter your city' });

  // Investment type: two buttons, only one can be chosen
  let chosen = '';
  const typeError = el('p', { class: 'las-form-error', role: 'alert' });
  const typeButtons = INVESTMENT_TYPES.map((label) => {
    const button = el('button', { type: 'button', class: 'las-form-choice', 'aria-pressed': 'false' }, label);
    button.addEventListener('click', () => {
      chosen = label;
      typeError.textContent = '';
      typeButtons.forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
    });
    return button;
  });

  const button = el('button', { type: 'submit', class: 'las-form-button' }, 'Request a Call Back');
  const message = el('p', { class: 'las-form-error las-form-submit-error', role: 'alert' });

  // Numbers only in the amount boxes, capital letters in the PAN box
  [amount, loan].forEach((input) => {
    input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, ''); });
  });
  pan.addEventListener('input', () => { pan.value = pan.value.toUpperCase(); });

  const form = el(
    'form',
    { class: 'las-form-screen', novalidate: '' },
    el('p', { class: 'las-form-verified' }, '✓ Mobile number verified'),
    field('las-form-pan', 'PAN', pan),
    el(
      'div',
      { class: 'las-form-field' },
      el('span', { class: 'las-form-label' }, 'Investment type'),
      el('div', { class: 'las-form-choices' }, ...typeButtons),
      typeError,
    ),
    el(
      'div',
      { class: 'las-form-row' },
      field('las-form-amount', 'Investment amount', amount),
      field('las-form-loan', 'Loan required', loan),
    ),
    el(
      'div',
      { class: 'las-form-row' },
      field('las-form-state', 'State', stateSelect),
      field('las-form-city', 'City', city),
    ),
    button,
    message,
  );

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    message.textContent = '';
    const results = [
      showError(pan, isPan(pan.value) ? '' : 'Please enter a valid PAN, for example ABCDE1234F.'),
      showError(amount, isAmount(amount.value) ? '' : 'Please enter the investment amount.'),
      showError(loan, isAmount(loan.value) ? '' : 'Please enter the loan amount.'),
      showError(stateSelect, stateSelect.value ? '' : 'Please select your state.'),
      showError(city, city.value.trim() ? '' : 'Please enter your city.'),
    ];
    typeError.textContent = chosen ? '' : 'Please choose an investment type.';
    if (results.includes(false) || !chosen) return;

    button.disabled = true;
    try {
      await saveLead({
        name: state.name,
        mobile: state.mobile,
        pan: pan.value,
        investmentType: chosen,
        investmentAmount: amount.value,
        loanRequired: loan.value,
        state: stateSelect.value,
        city: city.value.trim(),
      });
      go('thanks');
    } catch (error) {
      message.textContent = 'We could not send your request. Please try again.';
    }
    button.disabled = false;
  });
  return form;
}

function buildThanksScreen(go, state) {
  const again = el('button', { type: 'button', class: 'las-form-text-button' }, 'Start again');
  again.addEventListener('click', () => {
    state.name = '';
    state.mobile = '';
    go('contact');
  });
  return el(
    'div',
    { class: 'las-form-screen las-form-thanks', role: 'status' },
    el('span', { class: 'las-form-tick', 'aria-hidden': 'true' }, '✓'),
    el('h3', {}, 'Thank you, we’ve got your request'),
    el('p', {}, 'A loan expert will call you on your verified mobile number to check your limit '
      + 'and help you apply.'),
    again,
  );
}

/* ---------- mounting ---------- */

// Builds the form, puts it in the card after the card text, and hides the fallback button.
export default function mountForm(card) {
  const state = { name: '', mobile: '' };
  const screens = {};
  const wrapper = el('div', { class: 'las-form' });

  const steps = {
    contact: 1, otp: 2, details: 3, thanks: 3,
  };
  const progress = el('div', { class: 'las-form-progress', 'aria-hidden': 'true' });
  [1, 2, 3].forEach(() => progress.append(el('span')));

  // Shows one screen and hides the others
  const go = (name) => {
    Object.entries(screens).forEach(([key, screen]) => {
      const visible = key === name;
      if (screen.hidden !== !visible) screen.dispatchEvent(new Event(visible ? 'show' : 'hide'));
      screen.hidden = !visible;
    });
    [...progress.children].forEach((bar, index) => {
      bar.classList.toggle('las-form-done', index < steps[name]);
    });
    wrapper.dataset.step = name;
  };

  Object.assign(screens, {
    contact: buildContactScreen(go, state),
    otp: buildOtpScreen(go),
    details: buildDetailsScreen(go, state),
    thanks: buildThanksScreen(go, state),
  });
  wrapper.append(progress, ...Object.values(screens));
  go('contact');

  card.append(wrapper);
  card.classList.add('las-hero-card-form');
}
