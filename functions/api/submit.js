const ALLOWED_HOSTNAMES = ["alvinlim.dev", "www.alvinlim.dev"];
const EXPECTED_TURNSTILE_ACTION = "contact";
const MIN_SUBMIT_MS = 3000; // Reject submissions faster than 3 seconds
const MAX_SUBMIT_MS = 2 * 60 * 60 * 1000; // Expire form tokens after 2 hours
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function getRequestHostname(request) {
  const headerValue =
    request.headers.get("Origin") || request.headers.get("Referer");
  if (!headerValue) return "";
  try {
    return new URL(headerValue).hostname;
  } catch {
    return "";
  }
}

function fromBase64Url(base64url) {
  const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(
    base64.length + ((4 - (base64.length % 4)) % 4),
    "=",
  );
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function verifySignedTimestamp(token, secret) {
  if (!secret) {
    return {
      valid: false,
      status: 500,
      code: "server_error",
      error: "Server configuration error. Please try again later.",
    };
  }

  if (!token || typeof token !== "string") {
    return {
      valid: false,
      status: 400,
      code: "missing_form_token",
      error: "Form security token is missing. Please refresh the page.",
      refreshToken: true,
    };
  }

  const parts = token.split(".");
  if (parts.length !== 2) {
    return {
      valid: false,
      status: 400,
      code: "invalid_form_token",
      error: "Invalid form security token. Please refresh the page.",
      refreshToken: true,
    };
  }

  const [issuedAtStr, signatureB64] = parts;
  const issuedAt = Number(issuedAtStr);
  if (!Number.isFinite(issuedAt)) {
    return {
      valid: false,
      status: 400,
      code: "invalid_form_token",
      error: "Invalid form security token. Please refresh the page.",
      refreshToken: true,
    };
  }

  let signatureBytes;
  try {
    signatureBytes = fromBase64Url(signatureB64);
  } catch {
    return {
      valid: false,
      status: 400,
      code: "invalid_form_token",
      error: "Invalid form security token. Please refresh the page.",
      refreshToken: true,
    };
  }

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );

  const isValidSig = await crypto.subtle.verify(
    "HMAC",
    key,
    signatureBytes,
    encoder.encode(issuedAtStr),
  );

  if (!isValidSig) {
    return {
      valid: false,
      status: 400,
      code: "invalid_form_token",
      error: "Invalid form security token. Please refresh the page.",
      refreshToken: true,
    };
  }

  const elapsed = Date.now() - issuedAt;
  if (elapsed < MIN_SUBMIT_MS) {
    return {
      valid: false,
      status: 400,
      code: "submitted_too_fast",
      error:
        "Form submitted too quickly. Please wait a few seconds and try again.",
    };
  }

  if (elapsed > MAX_SUBMIT_MS) {
    return {
      valid: false,
      status: 400,
      code: "form_token_expired",
      error: "Your form session expired. Please try submitting again.",
      refreshToken: true,
    };
  }

  return { valid: true };
}

export async function onRequestPost(context) {
  const url = new URL(context.request.url);
  const baseUrl = `${url.origin}/`;

  const acceptHeader = context.request.headers.get("Accept") || "";
  const isJsonExpected = acceptHeader.includes("application/json");

  const createResponse = (jsonPayload, status, redirectUrl) => {
    if (isJsonExpected) {
      return new Response(JSON.stringify(jsonPayload), {
        status,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      });
    }
    return Response.redirect(redirectUrl, 303);
  };

  try {
    // 1. Require valid Origin (or Referer fallback) to block cross-origin/scripted POSTs
    const requestHostname = getRequestHostname(context.request);
    if (!ALLOWED_HOSTNAMES.includes(requestHostname)) {
      return createResponse(
        { error: "Invalid request origin." },
        403,
        `${baseUrl}?status=error&msg=invalid_origin`,
      );
    }

    const data = await context.request.formData();
    const name = (data.get("name") || "")
      .toString()
      .replace(/[\r\n]+/g, " ")
      .trim();
    const email = (data.get("email") || "")
      .toString()
      .replace(/[\r\n]+/g, "")
      .trim();
    const message = (data.get("message") || "").toString().trim();
    const honeypot = (data.get("website") || "").toString().trim();
    const formToken = (data.get("form_token") || "").toString().trim();
    const turnstileResponse = data.get("cf-turnstile-response");

    // 2. Honeypot check: silently pretend it succeeded so bots don't adapt
    if (honeypot) {
      return createResponse(
        { success: true, message: "Thank you! Your message has been sent." },
        200,
        `${baseUrl}?status=success`,
      );
    }

    // 3. Signed HMAC timestamp check (rejects < 3s or > 2h)
    const timingCheck = await verifySignedTimestamp(
      formToken,
      context.env.FORM_SIGNING_SECRET,
    );
    if (!timingCheck.valid) {
      return createResponse(
        {
          error: timingCheck.error,
          ...(timingCheck.refreshToken ? { refreshToken: true } : {}),
        },
        timingCheck.status || 400,
        `${baseUrl}?status=error&msg=${timingCheck.code}`,
      );
    }

    // 4. Basic validation, email format & length caps
    if (!name || !email || !message) {
      return createResponse(
        { error: "Missing required fields." },
        400,
        `${baseUrl}?status=error&msg=missing_fields`,
      );
    }

    if (!EMAIL_REGEX.test(email)) {
      return createResponse(
        { error: "Please enter a valid email address." },
        400,
        `${baseUrl}?status=error&msg=invalid_email`,
      );
    }

    if (name.length > 100 || email.length > 150 || message.length > 5000) {
      return createResponse(
        { error: "Input exceeds maximum allowed length." },
        400,
        `${baseUrl}?status=error&msg=input_too_long`,
      );
    }

    // 5. Content filter: block URLs while allowing email addresses (including subdomains)
    const messageWithoutEmails = message.replace(
      /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g,
      "",
    );
    const hasUrl =
      /(https?:\/\/|www\.|\b[a-zA-Z0-9-]+\.(com|net|org|io|xyz|ru|cn|top|click|link)\b)/i.test(
        messageWithoutEmails,
      );
    if (hasUrl) {
      return createResponse(
        { error: "Links are not allowed in contact messages." },
        400,
        `${baseUrl}?status=error&msg=links_not_allowed`,
      );
    }

    // 6. Verify Turnstile token, action & hostname
    const turnstileSecretKey = context.env.TURNSTILE_SECRET_KEY;
    if (!turnstileSecretKey) {
      console.error("Missing TURNSTILE_SECRET_KEY environment variable");
      return createResponse(
        { error: "Server configuration error. Please try again later." },
        500,
        `${baseUrl}?status=error&msg=server_error`,
      );
    }

    if (
      typeof turnstileResponse !== "string" ||
      turnstileResponse.length === 0 ||
      turnstileResponse.length > 2048
    ) {
      return createResponse(
        { error: "Security verification token is missing." },
        400,
        `${baseUrl}?status=error&msg=missing_token`,
      );
    }

    let verifyResult;
    try {
      const verifyResponse = await fetch(
        "https://challenges.cloudflare.com/turnstile/v0/siteverify",
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          signal: AbortSignal.timeout(10_000),
          body: new URLSearchParams({
            secret: turnstileSecretKey,
            response: turnstileResponse,
            remoteip: context.request.headers.get("CF-Connecting-IP") || "",
          }),
        },
      );

      if (!verifyResponse.ok) {
        throw new Error(`Turnstile siteverify HTTP ${verifyResponse.status}`);
      }

      verifyResult = await verifyResponse.json();
    } catch (verifyErr) {
      console.error("Turnstile verification request failed", {
        message: verifyErr?.message,
      });
      return createResponse(
        { error: "Security verification failed. Please try again." },
        403,
        `${baseUrl}?status=error&msg=verification_failed`,
      );
    }

    if (
      !verifyResult.success ||
      !ALLOWED_HOSTNAMES.includes(verifyResult.hostname) ||
      verifyResult.action !== EXPECTED_TURNSTILE_ACTION
    ) {
      return createResponse(
        { error: "Security verification failed. Please try again." },
        403,
        `${baseUrl}?status=error&msg=verification_failed`,
      );
    }

    // 7. Send sanitized email via Resend
    const resendApiKey = context.env.RESEND_API_KEY;
    const toEmail = context.env.CONTACT_EMAIL;

    if (!resendApiKey || !toEmail) {
      console.error("Missing RESEND_API_KEY or CONTACT_EMAIL environment variable");
      return createResponse(
        { error: "Server configuration error. Please try again later." },
        500,
        `${baseUrl}?status=error&msg=server_error`,
      );
    }

    const safeName = escapeHtml(name);
    const safeEmail = escapeHtml(email);
    const safeMessage = escapeHtml(message).replace(/\n/g, "<br>");

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        from: "Website Contact Form <update@updates.alvinlim.dev>",
        to: [toEmail],
        reply_to: email,
        subject: `New Message from ${name}`,
        html: `<p><strong>Name:</strong> ${safeName}</p>
               <p><strong>Email:</strong> ${safeEmail}</p>
               <p><strong>Message:</strong><br>${safeMessage}</p>`,
      }),
    });

    if (response.ok) {
      return createResponse(
        { success: true, message: "Thank you! Your message has been sent." },
        200,
        `${baseUrl}?status=success`,
      );
    }

    const errorText = await response.text();
    console.error("Resend API error", {
      status: response.status,
      body: errorText,
    });
    return createResponse(
      { error: "Could not send your message right now. Please try again later." },
      500,
      `${baseUrl}?status=error&msg=email_failed`,
    );
  } catch (err) {
    console.error("Contact form submission error", { message: err?.message });
    return createResponse(
      { error: "A server error occurred. Please try again later." },
      500,
      `${baseUrl}?status=error&msg=server_error`,
    );
  }
}
