const form = document.getElementById("contactForm");
const submitBtn = document.getElementById("submitBtn");
const statusBanner = document.getElementById("formStatusBanner");
const turnstileEl = document.getElementById("turnstileWidget");
const formTokenInput = document.getElementById("formToken");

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

function handleTurnstileSuccess() {
  clearStatus();
  if (submitBtn) submitBtn.disabled = false;
}

function handleTurnstileExpired() {
  showStatus("error", "Security verification expired. Please verify again.");
  resetTurnstileWidget();
}

function handleTurnstileError() {
  if (submitBtn) submitBtn.disabled = true;
  showStatus(
    "error",
    "Security widget failed to load. Please refresh or disable strict blockers.",
  );
}

export function renderTurnstileWidget(theme = activeTurnstileTheme) {
  activeTurnstileTheme = theme === "light" ? "light" : "dark";
  if (!turnstileEl || !window.turnstile) return;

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
    callback: handleTurnstileSuccess,
    "expired-callback": handleTurnstileExpired,
    "error-callback": handleTurnstileError,
  });
}

export function setTurnstileTheme(theme) {
  const nextTheme = theme === "light" ? "light" : "dark";
  if (nextTheme === activeTurnstileTheme) return;
  activeTurnstileTheme = nextTheme;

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

export function initContactForm() {
  if (!form) return;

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
}
