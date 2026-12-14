# Git Size

A lightweight **Manifest V3** Chrome Extension to inspect any GitHub repository's size, metadata, and copyable shallow-clone command directly from the browser toolbar.

<img src="logo.png" alt="Git Size logo" width="160">

## Features

- **Works on any GitHub repository page** — root repo, `/tree/...`, `/blob/...`, `/issues`, `/pulls`, trailing slashes, or URLs with query strings and hash fragments.
- **Formatted repository size** — displays size in `KB`, `MB`, or `GB` (2 decimal places) along with the raw KB value from the GitHub API.
- **Repository metadata at a glance** — primary language, star count, default branch, and private repo indicator.
- **One-click shallow clone** — generates and copies `git clone --depth 1 https://github.com/{owner}/{repo}.git`.
- **10-minute local caching** — caches API responses in `chrome.storage.local` to stay snappy and conserve GitHub API quota, with a manual **Refresh** button when you want live data.
- **Graceful rate-limit handling & optional PAT** — handles GitHub API `403` rate limits cleanly with reset timing, and lets you store an optional Personal Access Token locally in the popup for private repositories and higher rate limits (5,000 req/hr).
- **Minimal permissions** — uses Manifest V3 with only `activeTab`, `storage`, and `https://api.github.com/*`.

## Installation (Chrome / Chromium / Edge / Brave — Manifest V3)

1. Download or clone this repository:
   ```bash
   git clone https://github.com/aBITnav/GitSize.git
   ```
2. Open your browser and navigate to `chrome://extensions/` (or `edge://extensions/` / `brave://extensions/`).
3. Enable **Developer mode** using the toggle in the top-right corner.
4. Click **Load unpacked** and select the cloned `GitSize` folder.
5. Pin **Git Size** to your toolbar, open any GitHub repository page, and click the extension icon.

## Private Repositories & Higher Rate Limits (Optional)

Unauthenticated requests to the GitHub REST API are limited to 60 requests/hour and cannot read private repositories.

1. Click the **Token** button in the top-right corner of the Git Size popup.
2. Paste a GitHub Personal Access Token (fine-grained or classic with `repo` read access for private repos).
3. Click **Save** — the token is stored strictly in your browser's `chrome.storage.local` and is only sent in `Authorization` headers to `https://api.github.com/*`.

## Development & Testing

Unit tests use Node.js's built-in test runner (`node:test`) with zero external dependencies (requires Node.js 18+):

```bash
node --test
```

## License

This project is licensed under the [MIT License](LICENSE).
