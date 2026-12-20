// GateScan Core Engine — Zero-Dependency EAA/WCAG 2.2 + Pre-Consent Pixel Compliance Scanner
import dns from 'node:dns/promises';
import net from 'node:net';

const TRACKING_COOKIES = [
  { pattern: /^_ga($|_)/i, vendor: 'Google Analytics', category: 'Analytics' },
  { pattern: /^_gid$/i, vendor: 'Google Analytics', category: 'Analytics' },
  { pattern: /^_gat/i, vendor: 'Google Analytics', category: 'Analytics' },
  { pattern: /^_fbp$/i, vendor: 'Meta Pixel', category: 'Marketing' },
  { pattern: /^_fbc$/i, vendor: 'Meta Pixel', category: 'Marketing' },
  { pattern: /^_tt_enable_cookie$/i, vendor: 'TikTok Pixel', category: 'Marketing' },
  { pattern: /^_ttp$/i, vendor: 'TikTok Pixel', category: 'Marketing' },
  { pattern: /^_uetsid$|^_uetvid$/i, vendor: 'Microsoft Ads UET', category: 'Marketing' },
  { pattern: /^hubspotutk$/i, vendor: 'HubSpot', category: 'Marketing' },
  { pattern: /^_hjSession/i, vendor: 'Hotjar', category: 'Analytics' },
  { pattern: /^_clck$|^_clsk$/i, vendor: 'Microsoft Clarity', category: 'Analytics' },
  { pattern: /^li_fat_id$/i, vendor: 'LinkedIn Insight', category: 'Marketing' },
  { pattern: /^_pin_unauth$/i, vendor: 'Pinterest Tag', category: 'Marketing' }
];

const TRACKER_SIGNATURES = [
  { id: 'gtm', name: 'Google Tag Manager', regex: /googletagmanager\.com\/gtm\.js/i, supportsConsentMode: true },
  { id: 'gtag', name: 'Google Analytics / gtag.js', regex: /googletagmanager\.com\/gtag\/js|google-analytics\.com\/analytics\.js/i, supportsConsentMode: true },
  { id: 'meta', name: 'Meta Pixel (Facebook)', regex: /connect\.facebook\.net\/[^"'\s]*fbevents\.js|fbq\s*\(\s*['"]init['"]/i, supportsConsentMode: false },
  { id: 'tiktok', name: 'TikTok Pixel', regex: /analytics\.tiktok\.com\/i18n\/pixel\/events\.js|ttq\.load\s*\(/i, supportsConsentMode: false },
  { id: 'hotjar', name: 'Hotjar', regex: /static\.hotjar\.com\/c\/hotjar-/i, supportsConsentMode: false },
  { id: 'clarity', name: 'Microsoft Clarity', regex: /clarity\.ms\/tag\//i, supportsConsentMode: false },
  { id: 'linkedin', name: 'LinkedIn Insight Tag', regex: /snap\.licdn\.com\/li\.lms-analytics\/insight\.min\.js/i, supportsConsentMode: false },
  { id: 'hubspot', name: 'HubSpot Tracking', regex: /js\.hs-scripts\.com\/|js-eu1\.hs-scripts\.com\//i, supportsConsentMode: false },
  { id: 'pinterest', name: 'Pinterest Tag', regex: /s\.pinimg\.com\/ct\/core\.js/i, supportsConsentMode: false },
  { id: 'snap', name: 'Snapchat Pixel', regex: /sc-static\.net\/scevent\.min\.js/i, supportsConsentMode: false },
  { id: 'twitter', name: 'X / Twitter Pixel', regex: /static\.ads-twitter\.com\/uwt\.js/i, supportsConsentMode: false },
  { id: 'segment', name: 'Segment Analytics', regex: /cdn\.segment\.com\/analytics\.js/i, supportsConsentMode: false }
];

const CONSENT_MODE_DEFAULT_DENIED_RE = /gtag\s*\(\s*['"]consent['"]\s*,\s*['"]default['"]\s*,\s*\{[\s\S]*?(?:ad_storage|analytics_storage)\s*:\s*['"]denied['"]/i;
const CMP_GATE_ATTR_RE = /\b(?:type\s*=\s*['"]text\/plain['"]|data-cookiecategory|data-cookieconsent|data-consent|data-category|data-uc-allowed|data-cmp-ab)\b/i;

function getAttr(tag, attrName) {
  const re = new RegExp(`(?:^|\\s)${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = tag.match(re);
  if (!m) return null;
  return (m[1] ?? m[2] ?? m[3] ?? '').trim();
}

function hasAttr(tag, attrName) {
  const re = new RegExp(`(?:^|\\s)${attrName}(?:\\s*=|\\s|>|\\/)`, 'i');
  return re.test(tag);
}

function stripTags(html) {
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

export function analyzeHtml({ url = 'local-file', html, setCookies = [], status = 200 }) {
  const findings = [];
  const addFinding = (f) => findings.push(f);

  // =========================================================================
  // AXIS A: PRE-CONSENT PIXEL & COOKIE LEAKAGE (GDPR / ePrivacy)
  // =========================================================================

  // 1. Non-essential tracking cookies set on initial unconsented HTTP response
  for (const rawCookie of setCookies) {
    const cookieName = rawCookie.split('=')[0]?.trim() || '';
    const matched = TRACKING_COOKIES.find((c) => c.pattern.test(cookieName));
    if (matched) {
      addFinding({
        id: `GDPR-COOKIE-${cookieName.toUpperCase()}`,
        axis: 'Pre-Consent Privacy',
        severity: 'CRITICAL',
        title: `Tracking cookie "${cookieName}" (${matched.vendor}) set before consent`,
        evidence: `Set-Cookie: ${rawCookie.slice(0, 120)}`,
        impact: `Non-essential ${matched.category} cookie dropped on initial GET response without user consent (ePrivacy Art. 5(3) / GDPR Art. 6).`,
        patch: `Remove server-side Set-Cookie for "${cookieName}" on unconsented requests. Only initialize ${matched.vendor} after explicit CMP opt-in.`
      });
    }
  }

  // 2. Analyze <script> tags for ungated trackers & Google Consent Mode v2 order
  const scriptRegex = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match;
  let consentModeDefaultIndex = -1;
  const scriptMatches = [];

  while ((match = scriptRegex.exec(html)) !== null) {
    const fullTag = match[0];
    const attrs = match[1] || '';
    const body = match[2] || '';
    const index = match.index;
    if (consentModeDefaultIndex === -1 && CONSENT_MODE_DEFAULT_DENIED_RE.test(body)) {
      consentModeDefaultIndex = index;
    }
    scriptMatches.push({ fullTag, attrs, body, index });
  }

  const detectedTrackers = new Set();
  for (const s of scriptMatches) {
    const isGated = CMP_GATE_ATTR_RE.test(s.attrs);
    const combined = `${s.attrs}\n${s.body}`;

    for (const tracker of TRACKER_SIGNATURES) {
      if (detectedTrackers.has(tracker.id)) continue;
      if (!tracker.regex.test(combined)) continue;
      detectedTrackers.add(tracker.id);

      if (isGated) continue;

      if (tracker.supportsConsentMode) {
        const hasValidConsentDefault = consentModeDefaultIndex !== -1 && consentModeDefaultIndex < s.index;
        if (!hasValidConsentDefault) {
          addFinding({
            id: `GDPR-PRECONSENT-${tracker.id.toUpperCase()}`,
            axis: 'Pre-Consent Privacy',
            severity: 'CRITICAL',
            title: `${tracker.name} loads before Google Consent Mode v2 default-denied`,
            evidence: s.fullTag.slice(0, 140).replace(/\s+/g, ' '),
            impact: `${tracker.name} fires on initial page load without prior "denied" consent state or CMP script gating.`,
            patch: `<script>\n  window.dataLayer = window.dataLayer || [];\n  function gtag(){dataLayer.push(arguments);}\n  gtag('consent', 'default', {\n    ad_storage: 'denied',\n    ad_user_data: 'denied',\n    ad_personalization: 'denied',\n    analytics_storage: 'denied',\n    wait_for_update: 500\n  });\n</script>\n<!-- Place BEFORE GTM / gtag.js -->`
          });
        }
      } else {
        addFinding({
          id: `GDPR-PRECONSENT-${tracker.id.toUpperCase()}`,
          axis: 'Pre-Consent Privacy',
          severity: 'CRITICAL',
          title: `${tracker.name} executes ungated on initial load`,
          evidence: s.fullTag.slice(0, 140).replace(/\s+/g, ' '),
          impact: `Third-party tracker fires before user consent is granted, leaking IP/device/behavioral data.`,
          patch: `<!-- Block execution until CMP grants marketing/analytics consent -->\n<script type="text/plain" data-cookiecategory="marketing">\n  /* Move ${tracker.name} snippet here or trigger via GTM Consent Mode */\n</script>`
        });
      }
    }
  }

  // =========================================================================
  // AXIS B: EAA / WCAG 2.2 AA TECHNICAL ACCESSIBILITY CHECKS
  // =========================================================================
  // Strip <script>, <style>, <noscript>, and HTML comments before DOM markup checks
  // to prevent false positives on inline JS regexes or template strings.
  const markupHtml = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');

  // 1. <html lang="..."> (WCAG 3.1.1)
  const htmlTagMatch = markupHtml.match(/<html\b[^>]*>/i);
  const langVal = htmlTagMatch ? getAttr(htmlTagMatch[0], 'lang') : null;
  if (!langVal) {
    addFinding({
      id: 'WCAG-3.1.1-LANG',
      axis: 'EAA / WCAG 2.2',
      severity: 'HIGH',
      title: 'Missing or empty <html lang> attribute',
      evidence: htmlTagMatch ? htmlTagMatch[0] : 'No <html> tag found',
      impact: 'Screen readers cannot select the correct pronunciation profile (WCAG 3.1.1 Level A).',
      patch: `<html lang="en"> <!-- Set primary ISO 639-1 language code -->`
    });
  }

  // 2. <title> (WCAG 2.4.2)
  const titleMatch = markupHtml.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (!titleMatch || !titleMatch[1].trim()) {
    addFinding({
      id: 'WCAG-2.4.2-TITLE',
      axis: 'EAA / WCAG 2.2',
      severity: 'HIGH',
      title: 'Missing or empty <title> element',
      evidence: titleMatch ? titleMatch[0] : 'No <title> found in <head>',
      impact: 'Assistive tech users cannot identify page purpose in tabs or history (WCAG 2.4.2 Level A).',
      patch: `<title>Descriptive Page Title | Brand Name</title>`
    });
  }

  // 3. Viewport zoom disabled (WCAG 1.4.4)
  const viewportMatch = markupHtml.match(/<meta\b[^>]*name\s*=\s*["']viewport["'][^>]*>/i);
  if (viewportMatch) {
    const content = getAttr(viewportMatch[0], 'content') || '';
    if (/user-scalable\s*=\s*(no|0)/i.test(content) || /maximum-scale\s*=\s*1(\.0+)?(\b|,)/i.test(content)) {
      addFinding({
        id: 'WCAG-1.4.4-ZOOM',
        axis: 'EAA / WCAG 2.2',
        severity: 'CRITICAL',
        title: 'Viewport meta disables pinch-to-zoom',
        evidence: viewportMatch[0],
        impact: 'Low-vision users cannot resize text up to 200% (WCAG 1.4.4 Level AA).',
        patch: `<meta name="viewport" content="width=device-width, initial-scale=1.0">`
      });
    }
  }

  // 4. Images missing alt attribute (WCAG 1.1.1)
  const imgRegex = /<img\b[^>]*>/gi;
  const missingAltImgs = [];
  while ((match = imgRegex.exec(markupHtml)) !== null) {
    const tag = match[0];
    if (!hasAttr(tag, 'alt') && getAttr(tag, 'role') !== 'presentation' && getAttr(tag, 'aria-hidden') !== 'true') {
      missingAltImgs.push(tag.slice(0, 100));
    }
  }
  if (missingAltImgs.length > 0) {
    addFinding({
      id: 'WCAG-1.1.1-IMG-ALT',
      axis: 'EAA / WCAG 2.2',
      severity: 'HIGH',
      title: `${missingAltImgs.length} <img> element(s) missing alt attribute`,
      evidence: missingAltImgs.slice(0, 3).join(' | '),
      impact: 'Screen readers announce raw filenames or skip meaningful visuals (WCAG 1.1.1 Level A).',
      patch: `<img src="..." alt="Concise description of image">\n<!-- For purely decorative images, explicitly use alt="" -->`
    });
  }

  // 5. Form inputs missing accessible label (WCAG 1.3.1 / 4.1.2)
  const labelForIds = new Set();
  const labelRegex = /<label\b[^>]*for\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
  while ((match = labelRegex.exec(markupHtml)) !== null) {
    labelForIds.add((match[1] || match[2] || match[3] || '').trim());
  }
  const inputRegex = /<(?:input|select|textarea)\b[^>]*>/gi;
  const unlabeledInputs = [];
  while ((match = inputRegex.exec(markupHtml)) !== null) {
    const tag = match[0];
    const type = (getAttr(tag, 'type') || 'text').toLowerCase();
    if (['hidden', 'submit', 'button', 'reset', 'image'].includes(type)) continue;
    const id = getAttr(tag, 'id');
    const hasLabel = (id && labelForIds.has(id)) || hasAttr(tag, 'aria-label') || hasAttr(tag, 'aria-labelledby') || hasAttr(tag, 'title');
    if (!hasLabel) {
      // Check if directly wrapped inside <label>...</label>
      const before = markupHtml.slice(Math.max(0, match.index - 200), match.index);
      const openLabelIdx = before.lastIndexOf('<label');
      const closeLabelIdx = before.lastIndexOf('</label>');
      if (!(openLabelIdx > closeLabelIdx)) {
        unlabeledInputs.push(tag.slice(0, 100));
      }
    }
  }
  if (unlabeledInputs.length > 0) {
    addFinding({
      id: 'WCAG-1.3.1-FORM-LABEL',
      axis: 'EAA / WCAG 2.2',
      severity: 'CRITICAL',
      title: `${unlabeledInputs.length} form field(s) missing accessible label`,
      evidence: unlabeledInputs.slice(0, 3).join(' | '),
      impact: 'Users with screen readers cannot tell what data to enter in checkout/contact forms (WCAG 1.3.1 / 4.1.2).',
      patch: `<label for="email">Work Email</label>\n<input id="email" name="email" type="email" autocomplete="email">`
    });
  }

  // 6. Empty buttons / icon-only links without accessible name (WCAG 4.1.2)
  const interactiveRegex = /<(button|a)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
  const emptyControls = [];
  while ((match = interactiveRegex.exec(markupHtml)) !== null) {
    const tagName = match[1].toLowerCase();
    const attrs = match[2] || '';
    const inner = match[3] || '';
    if (tagName === 'a' && !hasAttr(`<a ${attrs}>`, 'href')) continue;
    const text = stripTags(inner);
    const hasImgAlt = /<img\b[^>]*alt\s*=\s*["'][^"']+["']/i.test(inner);
    const hasSvgTitle = /<title\b[^>]*>[^<]+<\/title>/i.test(inner);
    const hasAccessibleAttr = hasAttr(`<x ${attrs}>`, 'aria-label') || hasAttr(`<x ${attrs}>`, 'aria-labelledby') || hasAttr(`<x ${attrs}>`, 'title');
    if (!text && !hasImgAlt && !hasSvgTitle && !hasAccessibleAttr) {
      emptyControls.push(`<${tagName}${attrs.slice(0, 60)}>`);
    }
  }
  if (emptyControls.length > 0) {
    addFinding({
      id: 'WCAG-4.1.2-EMPTY-CONTROL',
      axis: 'EAA / WCAG 2.2',
      severity: 'HIGH',
      title: `${emptyControls.length} button/link(s) have no accessible name`,
      evidence: emptyControls.slice(0, 3).join(' | '),
      impact: 'Icon-only buttons/links are announced simply as "button" or "link" (WCAG 4.1.2 Level A).',
      patch: `<button type="button" aria-label="Open navigation menu">\n  <svg aria-hidden="true">...</svg>\n</button>`
    });
  }

  // 7. Heading hierarchy (missing H1 or skipped levels)
  const headingRegex = /<h([1-6])\b[^>]*>/gi;
  const levels = [];
  while ((match = headingRegex.exec(markupHtml)) !== null) {
    levels.push(Number(match[1]));
  }
  if (levels.length > 0 && !levels.includes(1)) {
    addFinding({
      id: 'WCAG-1.3.1-NO-H1',
      axis: 'EAA / WCAG 2.2',
      severity: 'MEDIUM',
      title: 'Page has headings but no <h1> landmark heading',
      evidence: `Found heading levels: ${levels.slice(0, 8).map((l) => `h${l}`).join(', ')}`,
      impact: 'Screen reader users navigate by <h1> to find main page content.',
      patch: `<h1>Primary Page Heading</h1>`
    });
  }
  let skippedJump = null;
  for (let i = 1; i < levels.length; i++) {
    if (levels[i] > levels[i - 1] + 1) {
      skippedJump = `h${levels[i - 1]} -> h${levels[i]}`;
      break;
    }
  }
  if (skippedJump) {
    addFinding({
      id: 'WCAG-1.3.1-HEADING-SKIP',
      axis: 'EAA / WCAG 2.2',
      severity: 'MEDIUM',
      title: `Skipped heading level detected (${skippedJump})`,
      evidence: `Heading sequence: ${levels.slice(0, 10).map((l) => `h${l}`).join(' -> ')}`,
      impact: 'Broken heading hierarchy confuses assistive document outline navigation.',
      patch: `Use sequential heading tags (<h1> -> <h2> -> <h3>) and style visual size via CSS classes.`
    });
  }

  // 8. Missing <main> landmark (WCAG 2.4.1)
  if (!/<main\b/i.test(markupHtml) && !/role\s*=\s*["']main["']/i.test(markupHtml)) {
    addFinding({
      id: 'WCAG-2.4.1-NO-MAIN',
      axis: 'EAA / WCAG 2.2',
      severity: 'MEDIUM',
      title: 'Missing <main> landmark region',
      evidence: 'No <main> tag or role="main" found',
      impact: 'Keyboard and screen-reader users cannot jump directly past repeating navigation (WCAG 2.4.1).',
      patch: `<a class="skip-link" href="#main-content">Skip to main content</a>\n<main id="main-content">...</main>`
    });
  }

  // 9. Focus outline suppression anti-pattern (WCAG 2.4.7)
  const styleBlocks = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n');
  if (/outline\s*:\s*(?:none|0)\b/i.test(styleBlocks) && !/:focus-visible/i.test(styleBlocks)) {
    addFinding({
      id: 'WCAG-2.4.7-FOCUS-OUTLINE',
      axis: 'EAA / WCAG 2.2',
      severity: 'HIGH',
      title: 'CSS removes focus outline without :focus-visible fallback',
      evidence: 'Inline <style> contains "outline: none/0" without ":focus-visible"',
      impact: 'Keyboard-only users lose visual indicator of active element (WCAG 2.4.7 Level AA).',
      patch: `/* Never strip focus without a visible replacement */\n:focus-visible {\n  outline: 2px solid #2563eb;\n  outline-offset: 2px;\n}`
    });
  }

  // Score calculation
  const penalties = { CRITICAL: 18, HIGH: 10, MEDIUM: 4 };
  const totalPenalty = findings.reduce((sum, f) => sum + (penalties[f.severity] || 4), 0);
  const score = Math.max(0, 100 - totalPenalty);

  const counts = {
    critical: findings.filter((f) => f.severity === 'CRITICAL').length,
    high: findings.filter((f) => f.severity === 'HIGH').length,
    medium: findings.filter((f) => f.severity === 'MEDIUM').length
  };

  return {
    tool: 'GateScan',
    version: '0.2.1',
    scannedAt: new Date().toISOString(),
    target: url,
    httpStatus: status,
    score,
    grade: score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 55 ? 'C' : score >= 35 ? 'D' : 'F',
    counts,
    findings,
    disclaimer: 'Technical evidence scan only (static HTML & HTTP headers — tags loaded dynamically via JavaScript, GTM containers, or SPA bundles are not detected). Not legal advice.'
  };
}

async function readBodyWithLimit(res, maxBytes) {
  const contentLength = Number(res.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    if (res.body && typeof res.body.cancel === 'function') {
      await res.body.cancel().catch(() => {});
    }
    throw new Error(`Response body exceeds limit (${contentLength} > ${maxBytes} bytes)`);
  }
  if (!res.body || typeof res.body.getReader !== 'function') {
    const text = await res.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw new Error(`Response body exceeds limit (${maxBytes} bytes)`);
    }
    return text;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error(`Response body exceeds limit (${maxBytes} bytes)`);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks).toString('utf8');
}

function isPrivateIpv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function isPrivateIp(ip) {
  const normalized = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (net.isIPv4(normalized)) return isPrivateIpv4(normalized);
  if (net.isIPv6(normalized)) {
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('::ffff:')) {
      const mapped = normalized.slice(7);
      if (net.isIPv4(mapped)) return isPrivateIpv4(mapped);
    }
    const firstHextet = parseInt(normalized.split(':')[0] || '0', 16);
    if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7 (ULA)
    if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10 (link-local)
    return false;
  }
  return true;
}

async function assertNotPrivateHost(urlObj) {
  const hostname = urlObj.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) {
    throw new Error(`Private/local IP blocked: ${hostname}`);
  }
  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) {
      throw new Error(`Private/local IP blocked: ${hostname}`);
    }
    return;
  }
  const records = await dns.lookup(hostname, { all: true });
  for (const rec of records) {
    if (isPrivateIp(rec.address)) {
      throw new Error(`Private/local IP blocked: ${hostname} -> ${rec.address}`);
    }
  }
}

export async function scanUrl(url, { timeoutMs = 15000, maxRedirects = 5, maxBytes = 5_000_000, blockPrivateIps = false } = {}) {
  let currentUrl = new URL(url);
  if (!['http:', 'https:'].includes(currentUrl.protocol)) {
    throw new Error(`Unsupported protocol: ${currentUrl.protocol}`);
  }
  if (blockPrivateIps) {
    await assertNotPrivateHost(currentUrl);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const visited = new Set([currentUrl.toString()]);
  const allSetCookies = [];

  try {
    let redirects = 0;
    while (true) {
      const res = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'GateScan/0.2.1 (+https://github.com/hestayn/gatescan)',
          'Accept': 'text/html,application/xhtml+xml'
        }
      });

      const hopCookies = typeof res.headers.getSetCookie === 'function'
        ? res.headers.getSetCookie()
        : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
      allSetCookies.push(...hopCookies);

      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        if (res.body && typeof res.body.cancel === 'function') {
          await res.body.cancel().catch(() => {});
        }
        redirects++;
        if (redirects > maxRedirects) {
          throw new Error(`Too many redirects (max ${maxRedirects})`);
        }
        const nextUrl = new URL(res.headers.get('location'), currentUrl);
        if (!['http:', 'https:'].includes(nextUrl.protocol)) {
          throw new Error(`Unsupported redirect protocol: ${nextUrl.protocol}`);
        }
        if (blockPrivateIps) {
          await assertNotPrivateHost(nextUrl);
        }
        const nextStr = nextUrl.toString();
        if (visited.has(nextStr)) {
          throw new Error(`Redirect loop detected: ${nextStr}`);
        }
        visited.add(nextStr);
        currentUrl = nextUrl;
        continue;
      }

      const contentType = res.headers.get('content-type') || '';
      if (contentType && !/html|xhtml|xml|text\/plain/i.test(contentType)) {
        if (res.body && typeof res.body.cancel === 'function') {
          await res.body.cancel().catch(() => {});
        }
        throw new Error(`Target returned non-HTML content-type: ${contentType}`);
      }

      const html = await readBodyWithLimit(res, maxBytes);
      return analyzeHtml({ url: currentUrl.toString(), html, setCookies: allSetCookies, status: res.status });
    }
  } finally {
    clearTimeout(timer);
  }
}
