/*
 * LAS hero call-back form ("Get a call back from a loan expert").
 *
 * Four screens inside the hero card, shown one at a time:
 *   1. contact   - name, mobile number, consent tick, "Get OTP"
 *   2. otp       - four OTP boxes, "Resend OTP", "Verify OTP", "Change mobile number"
 *   3. details   - PAN, investment type, amounts, state, city, "Request a Call Back"
 *   4. thanks    - thank-you message and "Start again"
 *
 * API flow: Get OTP -> generate-otp, Verify OTP -> verify-otp then las-lead/create (the lead is
 * saved as Partial), Request a Call Back -> las-lead/complete. The OTP URLs and the access token
 * come from the apply loan form helpers (blocks/applyloanform); the two lead URLs come from the
 * placeholders sheet (rows lasleadcreateurl and lasleadcompleteurl, e.g. "las-lead/create").
 * The form is built only when JavaScript runs. The card heading, text and fallback button
 * stay in the page HTML, so the page still works with JavaScript off.
 */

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

// These exact words are what the lead API accepts
const INVESTMENT_TYPES = ['Mutual Funds', 'Shares'];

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

// Same rule as the API: 2-100 characters, letters, spaces, . and '
const isName = (value) => /^[A-Za-z][A-Za-z .']{1,99}$/.test(value.trim());
const isMobile = (value) => /^[6-9]\d{9}$/.test(value);
const isPan = (value) => /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(value);
const isAmount = (value) => /^\d+$/.test(value) && Number(value) > 0;
// The API accepts a loan from Rs 50,000 to Rs 30 Crore
const isLoanAmount = (value) => (
  isAmount(value) && Number(value) >= 50000 && Number(value) <= 300000000
);

/* ---------- API calls (see the "Get a Call Back Lead API" document, v1.0) ---------- */

// Fixed values the API asks for
const API_SOURCE = 'LAS';
const API_PRODUCT = 'LAS';

// Campaign tracking values that are passed on to the lead API when they are in the page address
const TRACKING_KEYS = [
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_adgroup', 'utm_content', 'utm_device',
  'utm_keyword', 'utm_location', 'utm_term', 'utm_cohort', 'gclid', 'fclid',
];

// Messages for the API status codes. The text is the one the API document suggests.
const OTP_MESSAGES = {
  105: 'Please enter your mobile number.',
  106: 'Please enter a valid 10-digit mobile number.',
  107: 'Please accept the consent to continue.',
  137: 'Please enter the OTP.',
  138: 'OTP expired, please resend.',
  139: 'Incorrect OTP, please try again.',
  141: 'You have reached the resend limit. Please try again later.',
  142: 'Too many incorrect attempts. Please request a new OTP.',
  429: 'Too many requests. Please try again later.',
};
// After these codes the OTP session is no longer usable: the visitor must ask for a new OTP
const RESTART_CODES = [134, 136, 142];
const GENERIC_ERROR = 'Something went wrong. Please try again.';

// What we keep between steps. It lives in memory only (the API asks us not to store the OTP
// session or the verification token in the browser).
const session = {
  authId: '', // identifies the OTP session, used for resend and verify
  token: '', // proof that the OTP was verified, used once to save the lead
  leadRefId: '', // returned when the lead is saved, used to complete it
};

// An error that carries a message that is safe to show to the visitor.
// `restart` is true when the visitor has to begin again from the first screen.
// `done` is true when the request was in fact already submitted (nothing to show as an error).
class FormError extends Error {
  constructor(message, { restart = false, done = false } = {}) {
    super(message);
    this.restart = restart;
    this.done = done;
  }
}

// Loads the shared API helpers only when the visitor first needs them
async function loadApi() {
  const [urls, api, aem] = await Promise.all([
    import('../applyloanform/loanformapiurls.js'),
    import('../applyloanform/loanformapi.js'),
    import('../../scripts/aem.js'),
  ]);
  const placeholders = await aem.fetchPlaceholders();
  return { urls, placeholders, getAccessToken: api.getAccessToken };
}

// Sends a POST and returns { status, json }. The body is read even for HTTP 429 etc.
async function post(url, token, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const json = await response.json().catch(() => ({}));
  return { status: response.status, json };
}

// Calls one of the three OTP APIs. Returns the response when StatusCode is 100,
// otherwise throws a FormError with the right message.
async function otpCall(urlName, body) {
  const { urls, getAccessToken } = await loadApi();
  const { status, json } = await post(urls[urlName], await getAccessToken(), body);
  const code = Number(json?.returnResponse?.StatusCode ?? status);
  if (code === 100) return json;
  const restart = RESTART_CODES.includes(code);
  throw new FormError(OTP_MESSAGES[code] || GENERIC_ERROR, { restart });
}

async function sendOtp(mobile) {
  const json = await otpCall('generateOTPURL', {
    mobileno: mobile, source: API_SOURCE, productName: API_PRODUCT, consent: true,
  });
  session.authId = json.AuthUniqueId;
  session.token = '';
  session.leadRefId = '';
}

async function resendOtp() {
  await otpCall('resendOTPUrl', {
    authuniqueid: session.authId, source: API_SOURCE, productName: API_PRODUCT,
  });
}

// Checks the OTP. Throws when it is wrong; on success keeps the verification token.
async function verifyOtp(code) {
  const json = await otpCall('verifyOTPURL', {
    authuniqueid: session.authId, otp: code, source: API_SOURCE,
  });
  session.token = json.AuthUniqueId;
}

// Calls a lead API (las-lead/create or las-lead/complete). Returns the response on success.
// For these APIs the HTTP status and ReturnResponse.StatusCode are the same number.
async function leadCall(placeholderName, body, handleCode) {
  const { urls, placeholders, getAccessToken } = await loadApi();
  const value = placeholders[placeholderName];
  if (!value) throw new FormError(GENERIC_ERROR);
  // The sheet can hold just the end of the address (for example "las-lead/create"). It is added
  // to the same base address the OTP calls use. A full address (https://...) is used as it is.
  const base = urls.generateOTPURL.replace(/generate-otp$/, '');
  const url = value.startsWith('http') ? value : `${base}${value.replace(/^\//, '')}`;
  const { status, json } = await post(url, await getAccessToken(), body);
  const code = Number(json?.ReturnResponse?.StatusCode ?? status);
  if (code === 200) return json;
  // The API writes its 400 messages for the visitor, so they can be shown as they are
  const errors = json?.ReturnResponse?.Errors;
  if (code === 400 && errors?.length) throw new FormError(errors.join(' '));
  throw handleCode(code);
}

// Step 2: saves the lead as "Partial" straight after the OTP is verified
async function createLead(name, mobile) {
  const tracking = {};
  const params = new URLSearchParams(window.location.search);
  TRACKING_KEYS.forEach((key) => { if (params.get(key)) tracking[key] = params.get(key); });

  const json = await leadCall('lasleadcreateurl', {
    authToken: session.token, name, mobileNo: mobile, ...tracking,
  }, (code) => {
    // The token is no longer usable after these codes, so the next try must verify again
    if ([401, 403, 409].includes(code)) session.token = '';
    if (code === 401) return new FormError('Your verification has expired. Please verify the OTP again.');
    if (code === 403 || code === 409) return new FormError('Please start again and request a new OTP.', { restart: true });
    return new FormError(GENERIC_ERROR);
  });
  session.leadRefId = json.LeadRefId;
  // The token can be used only once
  session.token = '';
}

// Step 3: adds the details and marks the lead "Complete".
// Returns normally when the request is submitted (also when the API says it was submitted before).
async function completeLead(data) {
  try {
    await leadCall('lasleadcompleteurl', {
      leadRefId: session.leadRefId,
      mobileNo: data.mobile,
      pan: data.pan,
      investmentType: data.investmentType,
      investmentAmount: Number(data.investmentAmount),
      loanRequired: Number(data.loanRequired),
      state: data.state,
      city: data.city,
    }, (code) => {
      if (code === 404) return new FormError('We could not find your request. Please start again.', { restart: true });
      if (code === 409) return new FormError('', { done: true }); // already submitted
      return new FormError(GENERIC_ERROR);
    });
  } catch (error) {
    // Already submitted: the visitor still sees the thank-you screen
    if (!error.done) throw error;
  }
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
      message.textContent = error.message || 'We could not send the OTP. Please try again.';
    }
    button.disabled = false;
  });

  form.addEventListener('show', () => {
    name.value = state.name || '';
    mobile.value = state.mobile || '';
    // A message left by another screen, for example "Please start again"
    message.textContent = state.notice || '';
    state.notice = '';
  });
  return form;
}

function buildOtpScreen(go, state) {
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
      if (error.restart) {
        state.notice = error.message;
        go('contact');
        return;
      }
      message.textContent = error.message || 'We could not resend the OTP. Please try again.';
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
      // If the OTP was verified but saving failed, the visitor can press the button again
      // and only the saving is repeated (the token is still valid for about 5 minutes).
      if (!session.token) await verifyOtp(code);
      await createLead(state.name, state.mobile);
      go('details');
    } catch (error) {
      if (error.restart) {
        state.notice = error.message;
        go('contact');
      } else {
        message.textContent = error.message || 'We could not verify the OTP. Please try again.';
      }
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
      showError(loan, isLoanAmount(loan.value) ? '' : 'Loan amount must be between ₹50,000 and ₹30 Crore.'),
      showError(stateSelect, stateSelect.value ? '' : 'Please select your state.'),
      showError(city, city.value.trim() ? '' : 'Please enter your city.'),
    ];
    typeError.textContent = chosen ? '' : 'Please choose an investment type.';
    if (results.includes(false) || !chosen) return;

    button.disabled = true;
    try {
      await completeLead({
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
      if (error.restart) {
        state.notice = error.message;
        go('contact');
      } else {
        message.textContent = error.message || 'We could not send your request. Please try again.';
      }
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
  const state = { name: '', mobile: '', notice: '' };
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
    otp: buildOtpScreen(go, state),
    details: buildDetailsScreen(go, state),
    thanks: buildThanksScreen(go, state),
  });
  wrapper.append(progress, ...Object.values(screens));
  go('contact');

  card.append(wrapper);
  card.classList.add('las-hero-card-form');
}
