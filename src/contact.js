const form = document.getElementById('contactForm');
const submitBtn = document.getElementById('submitBtn');
const statusBanner = document.getElementById('formStatusBanner');
const turnstileEl = document.getElementById('turnstileWidget');

const FALLBACK_MESSAGES = {
  missing_fields: 'Please fill in all required fields.',
  missing_token: 'Security check missing. Please complete the verification widget.',
  verification_failed: 'Security verification failed. Please try again.',
  links_not_allowed: 'Links are not allowed in contact messages.',
  input_too_long: 'Your message exceeds the maximum allowed length.',
  invalid_origin: 'Invalid request origin.',
  email_failed: 'Could not send your message right now. Please try again later.',
  server_error: 'A server error occurred. Please try again later.',
};

function showStatus(type, text) {
  if (!statusBanner) return;
  statusBanner.textContent = text;
  statusBanner.className = `status-banner status-${type}`;
  statusBanner.setAttribute('role', 'alert');
}

function clearStatus() {
  if (!statusBanner) return;
  statusBanner.textContent = '';
  statusBanner.className = '';
  statusBanner.removeAttribute('role');
}

function resetTurnstileWidget() {
  if (submitBtn) submitBtn.disabled = true;
  if (window.turnstile && turnstileEl) {
    window.turnstile.reset(turnstileEl);
  }
}

// Global callbacks referenced by data-* attributes on #turnstileWidget
window.onTurnstileSuccess = () => {
  if (submitBtn) submitBtn.disabled = false;
};

window.onTurnstileExpired = () => {
  if (submitBtn) submitBtn.disabled = true;
  showStatus('error', 'Security verification expired. Please verify again.');
  resetTurnstileWidget();
};

window.onTurnstileError = () => {
  if (submitBtn) submitBtn.disabled = true;
  showStatus('error', 'Security widget failed to load. Please refresh or disable strict blockers.');
};

// Handle non-JS redirect fallback query params (?status=success / ?status=error&msg=...)
function handleRedirectQueryParams() {
  const params = new URLSearchParams(window.location.search);
  const status = params.get('status');
  const msgCode = params.get('msg');

  if (status === 'success') {
    showStatus('success', 'Thank you! Your message has been sent.');
  } else if (status === 'error') {
    showStatus('error', FALLBACK_MESSAGES[msgCode] || 'Something went wrong. Please try again.');
  }

  if (status) {
    window.history.replaceState({}, document.title, window.location.pathname);
  }
}

if (form) {
  handleRedirectQueryParams();

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearStatus();

    const formData = new FormData(form);
    const token = formData.get('cf-turnstile-response');

    if (!token) {
      showStatus('error', 'Please complete the security check before submitting.');
      return;
    }

    const originalBtnLabel = submitBtn.value;
    submitBtn.disabled = true;
    submitBtn.value = 'Sending...';

    try {
      const response = await fetch(form.action, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
        },
        body: formData,
      });

      let payload = {};
      try {
        payload = await response.json();
      } catch {
        payload = {};
      }

      if (response.ok && payload.success) {
        showStatus('success', payload.message || 'Thank you! Your message has been sent.');
        form.reset();
      } else {
        showStatus('error', payload.error || 'Unable to send message. Please try again.');
      }
    } catch {
      showStatus('error', 'Network error. Please check your connection and try again.');
    } finally {
      submitBtn.value = originalBtnLabel;
      // Always reset Turnstile after a POST so the spent token cannot be reused
      resetTurnstileWidget();
    }
  });
}