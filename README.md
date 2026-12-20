# Alvin Lim's Personal Homepage

Welcome to the repository for my personal homepage! This site serves as a lightweight digital hub showcasing my background, books, and contact form.

🌐 [alvinlim.dev](https://alvinlim.dev/)

---

## Tech Stack

Built with vanilla web technologies and Cloudflare Pages for minimal overhead:

* **HTML5 & Mobile-First CSS:** Semantic single-page layout (`src/styles.css`) using container queries, fluid typography, safe-area insets, and `prefers-reduced-motion` support.
* **Vanilla JavaScript (ES Modules):** Sticky navigation scroll-spy, WebGL2 moonlit night sky & drifting clouds background shader with SVG fallback, and deferred analytics/widget loading.
* **Cloudflare Pages Functions:** Serverless contact form API (`/api/form-token`, `/api/submit`) protected with Cloudflare Turnstile, HMAC signed timestamps, honeypot filtering, and Resend email delivery.

---

## Features

* **Zero Frameworks:** No runtime dependencies or build step required.
* **Optimized Assets:** AVIF/WebP `<picture>` fallbacks, self-hosted WOFF2 fonts, CSS `mask-image` vector icons, and long-lived cache headers.
* **Interactive WebGL2 Background:** Procedural moonlit night sky with a multi-layer twinkling starfield, crescent moon corona, occasional shooting star, sculpted drifting clouds with directional moonlit rim lighting, pointer/scroll parallax, adaptive mobile DPR, and automatic SVG fallback when WebGL2 is unavailable.

---

## Project Structure

```text
├── background/         # SVG fallback for WebGL2 shader
├── fonts/              # Self-hosted WOFF2 fonts
├── functions/api/      # Cloudflare Pages Functions (form-token, submit)
├── images/             # AVIF/WebP/JPEG images, SVG icons, and favicons
├── src/                # Client-side styles & ES modules (styles.css, script.js, shader.js, contact.js)
├── _headers            # CSP, security, and cache headers
├── 404.html            # Custom 404 page
├── index.html          # Main entry point
├── llms.txt            # AI context guide for automated agents
├── robots.txt          # Crawler directives
├── site.webmanifest    # Web app manifest
├── sitemap.xml         # XML sitemap
└── README.md           # Project documentation
```
