#!/usr/bin/env node
import fs from 'node:fs';
import { analyzeHtml, scanUrl } from '../src/scanner.js';
import { formatTerminal, formatMarkdown, formatHtml } from '../src/reporters.js';

function printHelp() {
  console.log(`GateScan v0.1.0 — EAA/WCAG 2.2 + Pre-Consent Pixel Compliance CLI

Usage:
  gatescan <url> [options]
  gatescan --file <path.html> [options]

Options:
  --format <terminal|json|markdown|html>  Output format (default: terminal)
  --out <path>                            Write output to file
  --fail-on <critical|high|none>          Exit code 1 threshold for CI (default: none)
  -h, --help                              Show help
`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes('-h') || args.includes('--help')) {
    printHelp();
    process.exit(0);
  }

  let targetUrl = null;
  let filePath = null;
  let format = 'terminal';
  let outPath = null;
  let failOn = 'none';

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--file') filePath = args[++i];
    else if (a === '--format') format = args[++i];
    else if (a === '--out') outPath = args[++i];
    else if (a === '--fail-on') failOn = args[++i];
    else if (!a.startsWith('-')) targetUrl = a;
  }

  let result;
  if (filePath) {
    const html = fs.readFileSync(filePath, 'utf8');
    result = analyzeHtml({ url: filePath, html });
  } else if (targetUrl) {
    const normalized = /^https?:\/\//i.test(targetUrl) ? targetUrl : `https://${targetUrl}`;
    result = await scanUrl(normalized);
  } else {
    console.error('Error: Provide a URL or --file <path.html>');
    process.exit(2);
  }

  let output;
  if (format === 'json') output = JSON.stringify(result, null, 2);
  else if (format === 'markdown') output = formatMarkdown(result);
  else if (format === 'html') output = formatHtml(result);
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
