---
title: "Security Headers, HttpOnly Sessions, and Rate Limiting Without a Framework Maze"
description: "A practical walkthrough of the defensive HTTP boundary every web app needs—and why you can implement it cleanly in under a hundred lines."
category: "architecture"
publishedAt: "2026-12-05"
readingTime: "3 min read"
featured: true
relatedProject: "dulak"
---

Security middleware does not need a dozen third-party packages to be effective. In fact, stacking opaque middleware wrappers often hides what your application actually enforces on every request.

Understanding the HTTP boundary makes it straightforward to implement and verify in any stack, whether Rust (`axum`), Go (`chi`), or TypeScript (`Hono`).

## 1. Keep sessions opaque and invisible to JavaScript

Storing bearer tokens in `localStorage` exposes user sessions to any XSS payload or compromised third-party script. Server-side opaque session IDs stored in cookies close that entire class of risk:

```text
Set-Cookie: sid=<random-256bit-id>; Path=/; HttpOnly; SameSite=Lax; Secure
```

- **`HttpOnly`** prevents `document.cookie` from reading the session token.
- **`SameSite=Lax`** blocks cross-site `POST` requests from automatically carrying session cookies while preserving normal link navigation.
- **`Secure`** ensures browsers never transmit the cookie over plaintext HTTP in production.

Pair this with `Argon2id` password hashing and short-lived, SHA-256 hashed single-use password reset tokens (60 minutes in `dulak`, 1 hour in `fondasi-rust`) so a leaked database dump still yields nothing immediately usable.

## 2. Rate-limit by route sensitivity, not uniformly

Global rate limits alone are either too strict for normal browsing or too loose to stop brute-force attacks. Separate your buckets:

- **Strict bucket** for `/login`, `/register`, `/forgot-password`, and token verification endpoints.
- **Standard bucket** for authenticated write endpoints and file uploads.
- **Explicit proxy awareness:** if your app sits behind Cloudflare or Caddy, configure trusted proxy handling (`TRUST_PROXY`) so rate limits key off real client IPs rather than lumping every user into the proxy's single IP bucket.

## 3. Baseline security headers, CSRF, and startup guards

Set defensive defaults in one middleware layer so individual handlers never forget:

```text
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=()
```

Pair those with a strict `Content-Security-Policy` tuned to your asset strategy (if your frontend avoids inline script tags and `onclick` attributes, your CSP stays short and auditable) and explicit CSRF enforcement on state-changing routes—such as `nosurf` in `fondasi-go`, Double-Submit-Cookie plus `x-csrf-token` in `fondasi-rust`, or origin-checked CSRF in `dulak`.

Finally, fail fast at boot: `dulak` validates required environment variables upfront in `src/server/config.ts`, and `slugpost-rust` refuses to start in production if `BASE_URL` still points to `localhost`.

## Why clarity beats magic

Whether you inspect the hand-rolled rate limiter in `dulak` or the Axum/Chi middleware in `fondasi-rust` and `fondasi-go`, every security boundary is plain code you can audit in five minutes. When something breaks, you never have to guess which hidden dependency swallowed a header.
