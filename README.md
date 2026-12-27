# Hashpad

[![CI](https://github.com/kikku25/hashpad/actions/workflows/ci.yml/badge.svg)](https://github.com/kikku25/hashpad/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

> A minimalist notepad and checklist that compresses the entire state directly into the URL hash using [LZString](https://github.com/pieroxy/lz-string).

**Live demo:** <https://kikku25.github.io/hashpad/>

Anyone who opens your link sees the exact same note or checklist — **no database, no login, no cookies, no trackers, and zero hosting cost.**

## Features

- **Checklist & Note modes** — switch freely between an interactive checklist and a Markdown-capable notepad (with lossless conversion between `- [ ]` / `- [x]` task lines and checklist rows).
- **100% URL-hash state** — edits compress into `#v1.<LZString>` in real time using `history.replaceState` (so typing doesn't spam your Back button).
- **Fork-on-edit sharing** — sharing a link gives recipients a snapshot; editing creates a brand-new URL without changing yours.
- **Fast keyboard & drag workflow** — `Enter` splits/adds items, `Backspace` deletes empty rows, `Alt+↑/↓` or drag handles reorder, multi-line paste turns bullets/numbers/tasks into items, and `Ctrl/Cmd+Shift+C` copies the link.
- **Live URL meter & inspector** — see exact URL length, raw JSON bytes vs. compressed hash size, savings percentage, and the encoded `#v1...` payload.
- **Safe Markdown preview** — HTML is escaped before rendering, links are restricted to `http://`, `https://`, and `mailto:`, and task checkboxes are clickable right inside Preview.
- **Corrupted-link protection** — truncated or unsupported links show a clear warning banner instead of crashing or silently overwriting the URL.
- **Undo toast** — deleting items, clearing completed tasks, or starting a blank pad can be undone immediately (plus `New` pushes a history entry so browser Back works too).
- **Export options** — copy as Markdown or plain text, download as `.md`, or print cleanly with the built-in print stylesheet.
- **Light & dark themes** — respects system preference with a manual toggle (only the theme choice uses `localStorage`; notes never leave the URL).
- **Zero-build, zero-CDN, strict CSP** — vendored `lz-string` v1.5.0 (4.8 KB), system fonts, and `connect-src 'none'` guaranteeing zero network requests.

## How It Works

```text
State Object
  └─▶ Compact JSON  ({ m: "c", t: "Groceries", i: [[0, "Milk"], [1, "Eggs"]] })
        └─▶ LZString.compressToEncodedURIComponent()
              └─▶ URL Fragment: #v1.N4IgLgng...
```

Because URL fragments (`#...`) are **never sent to the server** in HTTP requests, static hosts (including GitHub Pages) cannot read your note contents — the entire application runs in the browser.

### URL Length Guidelines

| Full URL length | Status | Practical compatibility |
| --- | --- | --- |
| `< 2,000 chars` | Safe everywhere | Browsers, messengers, email clients, and older proxies |
| `2,000 – 8,000 chars` | Long URL | Modern browsers handle it; some chat apps may truncate |
| `> 8,000 chars` | Very long | Consider shortening or downloading a `.md` backup |

> **Tip:** Hashpad is ideal for quick lists, trip plans, meeting notes, and handoff snippets — not huge documents.

## Running Locally

No `npm install` or build step required.

```bash
git clone https://github.com/kikku25/hashpad.git
cd hashpad

# Option 1: open directly in your browser
open index.html   # or double-click index.html

# Option 2: serve locally with Python
python -m http.server 8000
```

## Running Tests

Unit tests use Node's built-in test runner (Node.js 20+, zero dependencies):

```bash
npm test
```

## Deploy to GitHub Pages (Zero Cost)

1. Push `main` to [`kikku25/hashpad`](https://github.com/kikku25/hashpad).
2. Go to **Settings → Pages → Build and deployment**.
3. Set **Source** to **GitHub Actions**.
4. The included [`.github/workflows/pages.yml`](.github/workflows/pages.yml) deploys automatically to <https://kikku25.github.io/hashpad/> on every push to `main`.

## Project Structure

```text
.
├── .github/workflows/
│   ├── ci.yml              # Unit tests & static hygiene checks
│   └── pages.yml           # Zero-build GitHub Pages deployment
├── tests/
│   ├── state.test.js       # Compression, round-trip, corruption, and limit tests
│   └── markdown.test.js    # Safe Markdown & XSS tests
├── vendor/
│   ├── lz-string.min.js    # Upstream lz-string v1.5.0 (MIT)
│   └── lz-string.LICENSE   # Upstream MIT license
├── index.html              # Semantic app shell with strict CSP
├── styles.css              # Light/dark stationery design system + print styles
├── theme.js                # Flash-free theme initializer
├── state.js                # Versioned v1 URL-hash codec & converters
├── markdown.js             # Zero-dependency XSS-safe Markdown renderer
├── app.js                  # UI controller, keyboard/drag interactions, undo toast
├── favicon.svg             # Inline vector icon
├── package.json            # Zero-dependency test script & metadata
├── CONTRIBUTING.md         # Contribution guide
└── LICENSE                 # MIT License
```

## Privacy & Security

- **Zero network requests:** `index.html` declares `connect-src 'none'`. Nothing is ever transmitted to a backend or third party.
- **No encryption by default:** anyone with the full link can read the note. Treat shared Hashpad links like unlisted documents.
- **Strict input guards:** `state.js` validates hash prefixes, URI-safe characters, payload length caps, and schema types, and ignores unexpected keys. `markdown.js` escapes raw HTML before formatting and blocks unsafe link schemes (`javascript:`, `data:`, protocol-relative URLs).

## License

MIT © 2026 KRISHNA KUMAR — see [LICENSE](LICENSE).

Includes vendored [`lz-string`](vendor/lz-string.min.js) v1.5.0 by pieroxy under the MIT License ([`vendor/lz-string.LICENSE`](vendor/lz-string.LICENSE)).
