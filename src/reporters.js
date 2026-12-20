// GateScan Reporters — Terminal, Markdown (GitHub PR), and Agency-Grade HTML

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatTerminal(result) {
  const lines = [
    `============================================================`,
    ` GateScan v${result.version} — EAA/WCAG 2.2 + Pre-Consent Pixel Audit`,
    `============================================================`,
    ` Target   : ${result.target}`,
    ` Score    : ${result.score}/100 (Grade ${result.grade})`,
    ` Findings : ${result.counts.critical} CRITICAL | ${result.counts.high} HIGH | ${result.counts.medium} MEDIUM`,
    `------------------------------------------------------------`
  ];

  if (result.findings.length === 0) {
    lines.push(' PASS — No static pre-consent pixel or WCAG 2.2 issues detected.');
  } else {
    for (const f of result.findings) {
      lines.push(`\n[${f.severity}] ${f.id} (${f.axis})`);
      lines.push(`  Issue   : ${f.title}`);
      lines.push(`  Evidence: ${f.evidence}`);
      lines.push(`  Impact  : ${f.impact}`);
      lines.push(`  Fix     :\n    ${f.patch.replace(/\n/g, '\n    ')}`);
    }
  }
  lines.push(`\nNote: ${result.disclaimer}`);
  return lines.join('\n');
}

export function formatMarkdown(result) {
  const badge = result.score >= 85 ? 'PASS' : result.counts.critical > 0 ? 'FAIL (Critical Issues)' : 'WARN';
  const lines = [
    `## GateScan Compliance Report — ${badge}`,
    ``,
    `- **Target:** \`${result.target}\``,
    `- **Score:** **${result.score}/100** (Grade **${result.grade}**)`,
    `- **Summary:** ${result.counts.critical} Critical · ${result.counts.high} High · ${result.counts.medium} Medium`,
    `- **Scanned At:** ${result.scannedAt}`,
    ``
  ];

  if (result.findings.length === 0) {
    lines.push(`No static EAA/WCAG 2.2 or pre-consent pixel issues detected.`);
  } else {
    lines.push(`| Severity | Rule | Axis | Issue |`);
    lines.push(`|---|---|---|---|`);
    for (const f of result.findings) {
      lines.push(`| **${f.severity}** | \`${f.id}\` | ${f.axis} | ${f.title} |`);
    }
    lines.push(``);
    lines.push(`### Developer Code Patches`);
    for (const f of result.findings) {
      lines.push(`\n#### [${f.severity}] ${f.id}: ${f.title}`);
      lines.push(`- **Evidence:** \`${f.evidence.replace(/`/g, "'")}\``);
      lines.push(`- **Impact:** ${f.impact}`);
      lines.push('```html\n' + f.patch + '\n```');
    }
  }
  lines.push(`\n> *${result.disclaimer}*`);
  return lines.join('\n');
}

export function formatHtml(result) {
  const scoreColor = result.score >= 85 ? '#16a34a' : result.score >= 55 ? '#d97706' : '#dc2626';
  const rows = result.findings.map((f) => `
    <div class="card sev-${f.severity.toLowerCase()}">
      <div class="card-head">
        <span class="badge ${f.severity.toLowerCase()}">${escapeHtml(f.severity)}</span>
        <span class="rule">${escapeHtml(f.id)}</span>
        <span class="axis">${escapeHtml(f.axis)}</span>
      </div>
      <h3>${escapeHtml(f.title)}</h3>
      <p><strong>Evidence:</strong> <code>${escapeHtml(f.evidence)}</code></p>
      <p><strong>Impact:</strong> ${escapeHtml(f.impact)}</p>
      <p><strong>Developer Patch:</strong></p>
      <pre><code>${escapeHtml(f.patch)}</code></pre>
    </div>`).join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>GateScan Compliance Report — ${escapeHtml(result.target)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0f172a; color: #e2e8f0; margin: 0; padding: 32px 16px; line-height: 1.5; }
    main { max-width: 900px; margin: 0 auto; }
    header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #334155; padding-bottom: 20px; margin-bottom: 24px; flex-wrap: wrap; gap: 16px; }
    .score-box { background: #1e293b; border: 2px solid ${scoreColor}; border-radius: 12px; padding: 12px 24px; text-align: center; }
    .score-num { font-size: 2rem; font-weight: 800; color: ${scoreColor}; }
    .meta { color: #94a3b8; font-size: 0.9rem; }
    .card { background: #1e293b; border-radius: 10px; padding: 18px 20px; margin-bottom: 16px; border-left: 5px solid #64748b; }
    .sev-critical { border-left-color: #ef4444; }
    .sev-high { border-left-color: #f59e0b; }
    .sev-medium { border-left-color: #38bdf8; }
    .card-head { display: flex; gap: 10px; align-items: center; font-size: 0.8rem; margin-bottom: 8px; }
    .badge { padding: 2px 8px; border-radius: 4px; font-weight: 700; color: #fff; }
    .badge.critical { background: #dc2626; }
    .badge.high { background: #d97706; }
    .badge.medium { background: #0284c7; }
    .rule { font-family: monospace; color: #cbd5e1; }
    .axis { color: #94a3b8; margin-left: auto; }
    pre { background: #020617; padding: 12px; border-radius: 6px; overflow-x: auto; font-size: 0.85rem; color: #a7f3d0; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    footer { margin-top: 32px; color: #64748b; font-size: 0.82rem; border-top: 1px solid #1e293b; padding-top: 16px; }
  </style>
</head>
<body>
  <main>
    <header>
      <div>
        <h1 style="margin:0 0 6px 0;">GateScan Evidence Audit</h1>
        <div class="meta">Target: <code>${escapeHtml(result.target)}</code> · Scanned: ${escapeHtml(result.scannedAt)}</div>
        <div class="meta">${result.counts.critical} Critical · ${result.counts.high} High · ${result.counts.medium} Medium</div>
      </div>
      <div class="score-box">
        <div class="score-num">${result.score}/100</div>
        <div class="meta">Grade ${escapeHtml(result.grade)}</div>
      </div>
    </header>
    ${rows || '<div class="card"><p>No static EAA/WCAG 2.2 or pre-consent pixel issues detected.</p></div>'}
    <footer>${escapeHtml(result.disclaimer)} Generated by GateScan v${escapeHtml(result.version)} (Open-Core Compliance Engine).</footer>
  </main>
</body>
</html>`;
}
