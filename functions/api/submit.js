const ALLOWED_HOSTNAMES = ["alvinlim.dev", "www.alvinlim.dev"];

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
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
    // 1. Check Origin header to block direct cross-origin POST scripts
    const origin = context.request.headers.get("Origin");
    if (origin && !ALLOWED_HOSTNAMES.includes(new URL(origin).hostname)) {
      return createResponse(
        { error: "Invalid request origin." },
        403,
        `${baseUrl}?status=error&msg=invalid_origin`,
      );
    }

    const data = await context.request.formData();
    const name = (data.get("name") || "").toString().trim();
    const email = (data.get("email") || "").toString().trim();
    const message = (data.get("message") || "").toString().trim();
    const honeypot = (data.get("website") || "").toString().trim();
    const turnstileResponse = data.get("cf-turnstile-response");

    // 2. Honeypot check: pretend it succeeded so bots don't adapt
    if (honeypot) {
      return createResponse(
        { success: true, message: "Thank you! Your message has been sent." },
        200,
        `${baseUrl}?status=success`,
      );
    }

    // 3. Basic validation & length caps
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

    // 4. Content filter: block URLs and common SEO/marketing spam triggers
    const hasUrl =
      /(https?:\/\/|www\.|[a-zA-Z0-9-]+\.(com|net|org|io|xyz|ru|cn|top|click|link)\b)/i.test(
        message,
      );
    if (hasUrl) {
      return createResponse(
        { error: "Links are not allowed in contact messages." },
        400,
        `${baseUrl}?status=error&msg=links_not_allowed`,
      );
    }

    // 5. Verify Turnstile token & hostname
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

    // 6. Send sanitized email via Resend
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
