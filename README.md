# GateScan

**Zero-dependency EAA/WCAG 2.2 + Pre-Consent Pixel Compliance Engine for Developers & Agencies.**

> *Evidence scanner & copy-paste code patch generator — Not an overlay, not legal advice.*

- **Website & Browser Demo:** https://hestayn.github.io/gatescan/

## Why GateScan?
- **Pre-Consent Pixel & Cookie Leaks:** Detects non-essential `Set-Cookie` headers (`_ga`, `_fbp`, `_ttp`, `hubspotutk`, etc.) and ungated GTM / Meta / TikTok / Hotjar / Clarity / LinkedIn / HubSpot scripts firing before user consent or Google Consent Mode v2 `default: denied`.
- **EAA / WCAG 2.2 AA Technical Checks:** Catches missing `<html lang>`, empty `<title>`, disabled viewport zoom, missing `alt`, unlabeled form fields, empty icon buttons/links, heading jumps, missing `<main>`, and stripped focus outlines.
- **Actionable Patches:** Every finding includes a copy-paste HTML/JS/CSS fix snippet.
- **Zero Dependencies, Zero Cloud Lock-in:** Runs locally or inside your own GitHub Actions runner in under a second on Node.js 18+.

## Quick Start (Runs Immediately via GitHub)
```bash
npx github:hestayn/gatescan https://example.com
npx github:hestayn/gatescan https://example.com --format html --out audit-report.html
npx github:hestayn/gatescan https://example.com --format markdown --fail-on critical
```

## Batch Scanning, White-Label Reports & Agency Services
All source code in this repository is open source under the MIT License. Multi-client batch scanning (`--urls`) and white-label HTML reports (`--brand`) are gated behind a simple client-side key-format flag (`GSCAN-...`, honor-system / format check only — no cryptographic or online verification):
```bash
GATESCAN_LICENSE_KEY=GSCAN-XXXX-XXXX npx github:hestayn/gatescan --urls clients.txt --out-dir ./reports --brand "Your Agency"
```
- **Primary Paid Offer — $349 5-Site Agency Audit & Fix Pack (48h delivery):** Manual browser DevTools verification + private white-label HTML/PDF evidence reports + copy-paste GTM Consent Mode v2 & WCAG 2.2 patches for 5 client sites.
- **Upcoming Subscriptions (Waitlist):** Pro (`$49/mo`, 3 domains) & Agency (`$149/mo`, 25 domains) weekly monitoring — see [hestayn.github.io/gatescan](https://hestayn.github.io/gatescan/#pricing).
- **Batch CI exit codes:** With `--fail-on critical` or `--fail-on high`, unreachable/failed URLs also fail the run (exit code `1`) and a scan/error summary is printed at the end. With `--fail-on none`, the exit code remains `0`.
- **Report filenames:** Slugs combine hostname and path (e.g. `site_com_checkout.html`), capped at 80 characters, with `-2`, `-3`, etc. appended on collisions.

## Network & Security Notes
- Only `http:` and `https:` schemes are accepted (including across redirects); requests enforce a 15 s timeout, max 5 redirects with loop detection, and a 5 MB streaming response body limit.
- **Local / Private IPs (SSRF):** By design as a local developer CLI and CI tool, `scanUrl` allows scanning `localhost` and private/internal staging IPs by default (`blockPrivateIps: false`). If you call `scanUrl` from a server or untrusted web endpoint, pass `{ blockPrivateIps: true }` to block loopback, RFC1918, link-local, CGNAT, and private IPv6 addresses across both initial URLs and redirects.

## GitHub Action
```yaml
- uses: hestayn/gatescan@v0.2.1
  with:
    url: https://staging.your-site.eu
    fail-on: critical
```

## License
MIT — see [LICENSE](./LICENSE).
