# Contributing to Hashpad

Thanks for your interest in Hashpad! The goal is to stay **minimal, zero-dependency, offline-friendly, and zero-build**.

## Local Development

No install step is required.

- Open `index.html` directly in a browser, **or** serve the directory with any static HTTP server (for example `python -m http.server 8000`).
- Run the unit test suite (requires Node.js 20+):

```bash
npm test
```

## Guidelines

- **Keep runtime zero-dependency and zero-CDN.** Do not add external scripts, fonts, or analytics requests; `index.html` enforces `connect-src 'none'`.
- **Keep the URL hash format backward-compatible.** Any breaking change to the payload schema must introduce a new prefix (`v2.`) while keeping `v1.` decoding intact.
- **Avoid build steps** unless clearly justified. Hashpad runs straight from static files on GitHub Pages.
- **Add tests** in `tests/` for any change to `state.js` or `markdown.js`.
- **XSS safety:** escape all untrusted HTML before rendering and restrict links to safe schemes (`http:`, `https:`, `mailto:`).

## Submitting Changes

1. Fork the repository and create a branch from `main`.
2. Make focused changes and verify `npm test` passes.
3. Open a pull request describing what changed and why.
