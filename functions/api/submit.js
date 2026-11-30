const ALLOWED_HOSTNAMES = ["alvinlim.dev", "www.alvinlim.dev"];
const MIN_SUBMIT_MS = 3000; // Reject submissions faster than 3 seconds
const MAX_SUBMIT_MS = 2 * 60 * 60 * 1000; // Expire form tokens after 2 hours

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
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
      code: "server_error",
      error: "Server configuration error. Please try again later.",
    };
  }

  if (!token || typeof token !== "string") {
    return {
      valid: false,
      code: "missing_form_token",
      error: "Form security token is missing. Please refresh the page.",
      refreshToken: true,
    };
  }

  const parts = token.split(".");
  if (parts.length !== 2) {
    return {
      valid: false,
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
      code: "invalid_form_token",
      error: "Invalid form security token. Please refresh the page.",
      refreshToken: true,
    };
  }

  const elapsed = Date.now() - issuedAt;
  if (elapsed < MIN_SUBMIT_MS) {
    return {
      valid: false,
      code: "submitted_too_fast",
      error:
        "Form submitted too quickly. Please wait a few seconds and try again.",
    };
  }

  if (elapsed > MAX_SUBMIT_MS) {
    return {
      valid: false,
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
        headers: { "Content-Type": "application/json" },
      });
    }
    return Response.redirect(redirectUrl, 303);
  };

  try {
    // 1. Check Origin header to block cross-origin POST scripts
    const origin = context.request.headers.get("Origin");
    if (origin) {
      let originHostname = "";
      try {
        originHostname = new URL(origin).hostname;
      } catch {
        originHostname = "";
      }
      if (!ALLOWED_HOSTNAMES.includes(originHostname)) {
        return createResponse(
          { error: "Invalid request origin." },
          403,
          `${baseUrl}?status=error&msg=invalid_origin`,
        );
      }
    }

    const data = await context.request.formData();
    const name = (data.get("name") || "").toString().trim();
    const email = (data.get("email") || "").toString().trim();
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
        400,
        `${baseUrl}?status=error&msg=${timingCheck.code}`,
      );
    }

    // 4. Basic validation & length caps
    if (!name || !email || !message) {
      return createResponse(
        { error: "Missing required fields." },
        400,
        `${baseUrl}?status=error&msg=missing_fields`,
      );
    }

    if (name.length > 100 || email.length > 150 || message.length > 5000) {
      return createResponse(
        { error: "Input exceeds maximum allowed length." },
        400,
        `${baseUrl}?status=error&msg=input_too_long`,
      );
    }

    // 5. Content filter: block URLs and common SEO/marketing spam triggers
    const hasUrl =
      /(https?:\/\/|www\.|(?<!@)\b[a-zA-Z0-9-]+\.(com|net|org|io|xyz|ru|cn|top|click|link)\b)/i.test(
        message,
      );
    if (hasUrl) {
      return createResponse(
        { error: "Links are not allowed in contact messages." },
        400,
        `${baseUrl}?status=error&msg=links_not_allowed`,
      );
    }

    // 6. Verify Turnstile token & hostname
    const turnstileSecretKey = context.env.TURNSTILE_SECRET_KEY;
    if (!turnstileResponse) {
      return createResponse(
        { error: "Security verification token is missing." },
        400,
        `${baseUrl}?status=error&msg=missing_token`,
      );
    }

    const verifyResponse = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          secret: turnstileSecretKey,
          response: turnstileResponse,
          remoteip: context.request.headers.get("CF-Connecting-IP") || "",
        }),
      },
    );

    const verifyResult = await verifyResponse.json();
    if (
      !verifyResult.success ||
      !ALLOWED_HOSTNAMES.includes(verifyResult.hostname)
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

    const safeName = escapeHtml(name);
    const safeEmail = escapeHtml(email);
    const safeMessage = escapeHtml(message).replace(/\n/g, "<br>");

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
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
    return createResponse(
      { error: `Error sending email: ${errorText}` },
      500,
      `${baseUrl}?status=error&msg=email_failed`,
    );
  } catch (err) {
    return createResponse(
      { error: `Server error: ${err.message}` },
      500,
      `${baseUrl}?status=error&msg=server_error`,
    );
  }
}
