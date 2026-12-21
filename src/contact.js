const form = document.getElementById("contactForm");
const submitBtn = document.getElementById("submitBtn");
const statusBanner = document.getElementById("formStatusBanner");
const turnstileEl = document.getElementById("turnstileWidget");
const formTokenInput = document.getElementById("formToken");

const FALLBACK_MESSAGES = {
  missing_fields: "Please fill in all required fields.",
  invalid_email: "Please enter a valid email address.",
  missing_token:
    "Security check missing. Please complete the verification widget.",
  verification_failed: "Security verification failed. Please try again.",
  links_not_allowed: "Links are not allowed in contact messages.",
  input_too_long: "Your message exceeds the maximum allowed length.",
  invalid_origin: "Invalid request origin.",
  missing_form_token:
    "Form security token is missing. Please refresh the page.",
  invalid_form_token: "Invalid form security token. Please refresh the page.",
  submitted_too_fast:
    "Please take a moment to complete the form before submitting.",
  form_token_expired:
    "Your form session expired. Please refresh and try again.",
  email_failed:
    "Could not send your message right now. Please try again later.",
  server_error: "A server error occurred. Please try again later.",
};

function showStatus(type, text) {
  if (!statusBanner) return;
  statusBanner.textContent = text;
  statusBanner.className = `status-banner status-${type}`;
  statusBanner.setAttribute("role", type === "error" ? "alert" : "status");
}

function clearStatus() {
  if (!statusBanner) return;
  statusBanner.textContent = "";
  statusBanner.className = "";
  statusBanner.removeAttribute("role");
}

let turnstileWidgetId = null;
let activeTurnstileTheme =
  document.documentElement.dataset.theme === "light" ? "light" : "dark";

function resetTurnstileWidget() {
  if (submitBtn) submitBtn.disabled = true;
  if (window.turnstile && turnstileEl) {
    window.turnstile.reset(
      turnstileWidgetId !== null ? turnstileWidgetId : turnstileEl,
    );
  }
}

export function renderTurnstileWidget(theme = activeTurnstileTheme) {
  activeTurnstileTheme = theme === "light" ? "light" : "dark";
  if (!turnstileEl) return;

  turnstileEl.dataset.theme = activeTurnstileTheme;
  if (!window.turnstile) return;

  if (turnstileWidgetId !== null) {
    try {
      window.turnstile.remove(turnstileWidgetId);
    } catch {
      // Ignore if widget was already removed
    }
    turnstileWidgetId = null;
  }

  turnstileEl.innerHTML = "";
  if (submitBtn) submitBtn.disabled = true;

  turnstileWidgetId = window.turnstile.render(turnstileEl, {
    sitekey: turnstileEl.dataset.sitekey,
    action: turnstileEl.dataset.action || "contact",
    size: turnstileEl.dataset.size || "compact",
    theme: activeTurnstileTheme,
    callback: window.onTurnstileSuccess,
    "expired-callback": window.onTurnstileExpired,
    "error-callback": window.onTurnstileError,
  });
}

export function setTurnstileTheme(theme) {
  const nextTheme = theme === "light" ? "light" : "dark";
  if (nextTheme === activeTurnstileTheme) return;
  activeTurnstileTheme = nextTheme;

  if (!turnstileEl) return;
  turnstileEl.dataset.theme = nextTheme;

  if (window.turnstile && turnstileWidgetId !== null) {
    renderTurnstileWidget(nextTheme);
  }
}

export async function refreshFormToken() {
  if (!formTokenInput) return;
  try {
    const res = await fetch("/api/form-token", { cache: "no-store" });
    if (res.ok) {
      const { token } = await res.json();
      if (token) {
        formTokenInput.value = token;
      }
    }
  } catch {
    // Handled gracefully if missing at submit time
  }
}

// Global callbacks referenced by data-* attributes on #turnstileWidget
window.onTurnstileSuccess = () => {
  clearStatus();
  if (submitBtn) submitBtn.disabled = false;
};

window.onTurnstileExpired = () => {
  if (submitBtn) submitBtn.disabled = true;
  showStatus("error", "Security verification expired. Please verify again.");
  resetTurnstileWidget();
};

window.onTurnstileError = () => {
  if (submitBtn) submitBtn.disabled = true;
  showStatus(
    "error",
    "Security widget failed to load. Please refresh or disable strict blockers.",
  );
};

// Handle non-JS redirect fallback query params (?status=success / ?status=error&msg=...)
function handleRedirectQueryParams() {
  const params = new URLSearchParams(window.location.search);
  const status = params.get("status");
  const msgCode = params.get("msg");

  if (status === "success") {
    showStatus("success", "Thank you! Your message has been sent.");
  } else if (status === "error") {
    showStatus(
      "error",
      FALLBACK_MESSAGES[msgCode] || "Something went wrong. Please try again.",
    );
  }

  if (status) {
    window.history.replaceState({}, document.title, window.location.pathname);
    return true;
  }

  return false;
}

export function initContactForm() {
  if (!form) return false;

  const hadRedirectStatus = handleRedirectQueryParams();

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearStatus();

    if (formTokenInput && !formTokenInput.value) {
      refreshFormToken();
      showStatus(
        "error",
        "Initializing form session. Please wait a few seconds and click Submit again.",
      );
      return;
    }

    const formData = new FormData(form);
    const turnstileToken = formData.get("cf-turnstile-response");

    if (!turnstileToken) {
      showStatus(
        "error",
        "Please complete the security check before submitting.",
      );
      return;
    }

    const originalBtnLabel = submitBtn
      ? submitBtn.textContent.trim() || "Submit"
      : "Submit";
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Sending...";
    }

    try {
      const response = await fetch(form.action, {
        method: "POST",
        headers: {
          Accept: "application/json",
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
        showStatus(
          "success",
          payload.message || "Thank you! Your message has been sent.",
        );
        form.reset();
        await refreshFormToken();
      } else {
        showStatus(
          "error",
          payload.error || "Unable to send message. Please try again.",
        );
        if (payload.refreshToken) {
          await refreshFormToken();
        }
      }
    } catch {
      showStatus(
        "error",
        "Network error. Please check your connection and try again.",
      );
    } finally {
      if (submitBtn) {
        submitBtn.textContent = originalBtnLabel;
      }
      // Always reset Turnstile after a POST so the spent token cannot be reused
      resetTurnstileWidget();
    }
  });

  return hadRedirectStatus;
}
