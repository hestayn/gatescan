# GateScan

**Zero-dependency EAA/WCAG 2.2 + Pre-Consent Pixel Compliance Engine for Developers & Agencies.**

> *Evidence scanner & copy-paste code patch generator — Not an overlay, not legal advice.*

- **Website & Browser Demo:** https://hestayn.github.io/gatescan/
- **Pro Agency License ($149 one-time):** https://buy.polar.sh/polar_cl_UnnXVDMSLJcDLG05VYLn3fthikICaekGyyBc54RMhvt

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

## Pro Agency Mode (Commercial License Key)
Unlock multi-client batch scanning (`--urls`) and white-label HTML agency reports (`--brand`):
- **Get Commercial Agency License ($149 one-time, instant key):** [Buy on Polar](https://buy.polar.sh/polar_cl_UnnXVDMSLJcDLG05VYLn3fthikICaekGyyBc54RMhvt)
```bash
GATESCAN_LICENSE_KEY=GSCAN-XXXX-XXXX npx github:hestayn/gatescan --urls clients.txt --out-dir ./reports --brand "Your Agency"
```

## GitHub Action
```yaml
- uses: hestayn/gatescan@v0.2.1
  with:
    url: https://staging.your-site.eu
    fail-on: critical
```

## License
MIT (Core CLI & Public GitHub Action). Commercial Pro Agency features unlocked via `GSCAN-` license key.
