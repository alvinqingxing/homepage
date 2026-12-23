# Alvin Lim's Personal Homepage

Welcome to the repository for my personal homepage! This site serves as a lightweight digital hub showcasing my background, books, apps, and contact form.

🌐 [alvinlim.dev](https://alvinlim.dev/)

---

## Tech Stack

Built with vanilla web technologies and Cloudflare Pages for minimal overhead:

* **HTML5 & Mobile-First CSS:** Semantic single-page layout (`src/styles.css`) with light/dark theme support, container queries, fluid typography, safe-area insets, and `prefers-reduced-motion` support.
* **Vanilla JavaScript (ES Modules):** Sticky navigation scroll-spy, accessible scroll-snap apps carousel (`src/carousel.js`), light/dark WebGL2 sky & drifting clouds background shader (`src/shader.js`) with SVG fallbacks, and deferred analytics/widget loading.
* **Cloudflare Pages Functions:** Serverless contact form API (`/api/form-token`, `/api/submit`) protected with Cloudflare Turnstile, HMAC signed timestamps, honeypot filtering, and Resend email delivery.

---

## Features

* **Zero Frameworks:** No runtime dependencies or build step required.
* **Optimized Assets:** AVIF/WebP `<picture>` fallbacks, self-hosted WOFF2 fonts, CSS `mask-image` vector icons, and long-lived cache headers.
* **Interactive WebGL2 Background:** Procedural dark-mode night sky (twinkling starfield, full moon, occasional shooting star) and light-mode daytime sky (radiant sun, drifting cumulus/cirrus clouds, soaring bird) with pointer/scroll parallax, adaptive mobile DPR, and automatic dark/light SVG fallbacks when WebGL2 is unavailable.

---

## Project Structure

```text
├── background/         # Dark & light SVG fallbacks for the WebGL2 shader
├── fonts/              # Self-hosted WOFF2 fonts
├── functions/api/      # Cloudflare Pages Functions (form-token, submit)
├── images/             # AVIF/WebP/JPEG images, SVG icons, and favicons
├── src/                # Client-side styles & ES modules (styles.css, script.js, carousel.js, shader.js, contact.js)
├── _headers            # CSP, security, and cache headers
├── 404.html            # Custom 404 page
├── index.html          # Main entry point
├── LICENSE             # MIT License (source code)
├── llms.txt            # AI context guide for automated agents
├── robots.txt          # Crawler directives
├── site.webmanifest    # Web app manifest
├── sitemap.xml         # XML sitemap
└── README.md           # Project documentation
```

---

## License

* **Source Code:** The source code in this repository (`src/`, `functions/`, `background/`, `_headers`, and page templates) is licensed under the [MIT License](LICENSE).
* **Personal Content & Imagery:** Personal copy and biographical text (`index.html`, `llms.txt`), portrait images (`images/Alvin.*`), book covers (`images/Cambodia.*`, `images/SEA.*`), and personal favicons/branding are **All Rights Reserved** and may not be reused or redistributed without permission.
* **Third-Party Assets:** Self-hosted fonts in `fonts/` (`Inter`, `Josefin Sans`, `Limelight`) are licensed under the SIL Open Font License (OFL) 1.1. Third-party brand icons (`amazon.svg`, `github.svg`, `google.svg`, `linkedin.svg`) remain the property and trademarks of their respective owners.
