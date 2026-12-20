#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { analyzeHtml, scanUrl } from '../src/scanner.js';
import { formatTerminal, formatMarkdown, formatHtml } from '../src/reporters.js';

function isValidProKey(key) {
  return typeof key === 'string' && /^GSCAN-[A-Z0-9-]{8,}$/i.test(key.trim());
}

function buildUniqueSlug(rawUrl, usedSlugs, maxLen = 80) {
  const parsed = new URL(rawUrl);
  const host = parsed.hostname.replace(/^www\./i, '');
  const pathPart = parsed.pathname.replace(/^\/+|\/+$/g, '');
  const raw = pathPart ? `${host}_${pathPart}` : host;
  let base = raw
    .replace(/[^a-z0-9]+/gi, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
  if (!base) base = 'report';
  if (base.length > maxLen) {
    base = base.slice(0, maxLen).replace(/_+$/, '') || 'report';
  }
  if (!usedSlugs.has(base)) {
    usedSlugs.add(base);
    return base;
  }
  let counter = 2;
  while (true) {
    const suffix = `-${counter}`;
    const trimmedBase = base.slice(0, Math.max(1, maxLen - suffix.length)).replace(/_+$/, '') || 'report';
    const candidate = `${trimmedBase}${suffix}`;
    if (!usedSlugs.has(candidate)) {
      usedSlugs.add(candidate);
      return candidate;
    }
    counter++;
  }
}

function printHelp() {
  console.log(`GateScan v0.2.1 — EAA/WCAG 2.2 + Pre-Consent Pixel Compliance CLI

Usage:
  gatescan <url> [options]
  gatescan --file <path.html> [options]
  gatescan --urls <urls.txt> --out-dir <dir> [options]   (Pro Agency Batch Mode)

Options:
  --format <terminal|json|markdown|html>  Output format (default: terminal)
  --out <path>                            Write single report to file
  --out-dir <dir>                         Output directory for --urls batch HTML reports
  --fail-on <critical|high|none>          Exit code 1 threshold for CI (default: none)
  --license-key <GSCAN-...>               Commercial Pro License Key (or env GATESCAN_LICENSE_KEY)
  --brand <Agency Name>                   White-label report title/footer (requires Pro license key)
  -v, --version                           Show version
  -h, --help                              Show help
`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('-v') || args.includes('--version')) {
    console.log('gatescan v0.2.1');
    process.exit(0);
  }
  if (args.length === 0 || args.includes('-h') || args.includes('--help')) {
    printHelp();
    process.exit(0);
  }

  let targetUrl = null;
  let filePath = null;
  let urlsPath = null;
  let format = 'terminal';
  let outPath = null;
  let outDir = null;
  let failOn = 'none';
  let licenseKey = process.env.GATESCAN_LICENSE_KEY || null;
  let brand = null;

  const requireValue = (flag, idx) => {
    const val = args[idx + 1];
    if (!val || val.startsWith('-')) {
      console.error(`Error: Missing value for ${flag}`);
      process.exit(2);
    }
    return val;
  };

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--file') { filePath = requireValue(a, i); i++; }
    else if (a === '--urls') { urlsPath = requireValue(a, i); i++; }
    else if (a === '--format') { format = requireValue(a, i); i++; }
    else if (a === '--out') { outPath = requireValue(a, i); i++; }
    else if (a === '--out-dir') { outDir = requireValue(a, i); i++; }
    else if (a === '--fail-on') { failOn = requireValue(a, i); i++; }
    else if (a === '--license-key') { licenseKey = requireValue(a, i); i++; }
    else if (a === '--brand') { brand = requireValue(a, i); i++; }
    else if (!a.startsWith('-')) targetUrl = a;
    else {
      console.error(`Error: Unknown option "${a}". Run with --help for usage.`);
      process.exit(2);
    }
  }

  if (!['terminal', 'json', 'markdown', 'html'].includes(format)) {
    console.error(`Error: Unsupported --format "${format}". Use terminal, json, markdown, or html.`);
    process.exit(2);
  }
  if (!['critical', 'high', 'none'].includes(failOn)) {
    console.error(`Error: Unsupported --fail-on "${failOn}". Use critical, high, or none.`);
    process.exit(2);
  }

  const proUnlocked = isValidProKey(licenseKey);
  if (brand && !proUnlocked) {
    console.error('Error: --brand white-label reporting requires a GateScan Pro license key (--license-key GSCAN-... or GATESCAN_LICENSE_KEY).');
    process.exit(2);
  }

  // Batch Mode (--urls)
  if (urlsPath) {
    if (!proUnlocked) {
      console.error('Error: --urls multi-client batch scanning requires a GateScan Pro license key (--license-key GSCAN-...).');
      process.exit(2);
    }
    const urls = fs.readFileSync(urlsPath, 'utf8')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));
    if (outDir) fs.mkdirSync(outDir, { recursive: true });

    let anyFail = false;
    let scannedCount = 0;
    let errorCount = 0;
    const usedSlugs = new Set();
    for (const u of urls) {
      const normalized = /^https?:\/\//i.test(u) ? u : `https://${u}`;
      try {
        const res = await scanUrl(normalized);
        scannedCount++;
        const slug = buildUniqueSlug(normalized, usedSlugs);
        if (outDir) {
          const dest = path.join(outDir, `${slug}.html`);
          fs.writeFileSync(dest, formatHtml(res, { brand, whiteLabel: Boolean(brand) }), 'utf8');
        }
        console.log(`${normalized} | Score: ${res.score}/100 (${res.grade}) | C:${res.counts.critical} H:${res.counts.high} M:${res.counts.medium}`);
        if (failOn === 'critical' && res.counts.critical > 0) anyFail = true;
        if (failOn === 'high' && (res.counts.critical > 0 || res.counts.high > 0)) anyFail = true;
      } catch (err) {
        errorCount++;
        console.error(`${normalized} | ERROR: ${err.message}`);
        if (failOn === 'critical' || failOn === 'high') anyFail = true;
      }
    }
    console.log(`Summary: ${scannedCount} scanned, ${errorCount} error(s)`);
    if (anyFail) process.exit(1);
    return;
  }

  let result;
  if (filePath) {
    const html = fs.readFileSync(filePath, 'utf8');
    result = analyzeHtml({ url: filePath, html });
  } else if (targetUrl) {
    const normalized = /^https?:\/\//i.test(targetUrl) ? targetUrl : `https://${targetUrl}`;
    result = await scanUrl(normalized);
  } else {
    console.error('Error: Provide a URL, --file <path.html>, or --urls <urls.txt>');
    process.exit(2);
  }

  let output;
  if (format === 'json') output = JSON.stringify(result, null, 2);
  else if (format === 'markdown') output = formatMarkdown(result);
  else if (format === 'html') output = formatHtml(result, { brand, whiteLabel: Boolean(brand && proUnlocked) });
  else output = formatTerminal(result);

  if (outPath) {
    fs.writeFileSync(outPath, output, 'utf8');
    console.log(`Report saved to ${outPath} (Score: ${result.score}/100, Grade ${result.grade})`);
  } else {
    console.log(output);
  }

  if (failOn === 'critical' && result.counts.critical > 0) process.exit(1);
  if (failOn === 'high' && (result.counts.critical > 0 || result.counts.high > 0)) process.exit(1);
}

main().catch((err) => {
  console.error(`GateScan Error: ${err.message}`);
  process.exit(2);
});
