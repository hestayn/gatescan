import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeHtml } from '../src/scanner.js';

test('detects pre-consent Meta Pixel, ungated GTM, tracking cookies, and WCAG 2.2 failures', () => {
  const dirtyHtml = `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=no">
  <script async src="https://www.googletagmanager.com/gtm.js?id=GTM-XXXX"></script>
  <script>fbq('init', '1234567890');</script>
  <style>a:focus { outline: none; }</style>
</head>
<body>
  <div class="nav"><a href="/cart"><svg></svg></a></div>
  <h3>Welcome</h3>
  <img src="/hero.jpg">
  <form><input type="email" placeholder="Email"></form>
</body>
</html>`;

  const res = analyzeHtml({
    url: 'https://example-shop.eu',
    html: dirtyHtml,
    setCookies: ['_ga=GA1.2.123456; Path=/', '_fbp=fb.1.999; Path=/']
  });

  const ids = res.findings.map((f) => f.id);
  assert.ok(ids.includes('GDPR-COOKIE-_GA'));
  assert.ok(ids.includes('GDPR-COOKIE-_FBP'));
  assert.ok(ids.includes('GDPR-PRECONSENT-GTM'));
  assert.ok(ids.includes('GDPR-PRECONSENT-META'));
  assert.ok(ids.includes('WCAG-3.1.1-LANG'));
  assert.ok(ids.includes('WCAG-2.4.2-TITLE'));
  assert.ok(ids.includes('WCAG-1.4.4-ZOOM'));
  assert.ok(ids.includes('WCAG-1.1.1-IMG-ALT'));
  assert.ok(ids.includes('WCAG-1.3.1-FORM-LABEL'));
  assert.ok(ids.includes('WCAG-4.1.2-EMPTY-CONTROL'));
  assert.ok(ids.includes('WCAG-2.4.1-NO-MAIN'));
  assert.ok(ids.includes('WCAG-2.4.7-FOCUS-OUTLINE'));
  assert.ok(res.score < 35);
  assert.equal(res.grade, 'F');
});

test('passes compliant page with Consent Mode v2 default-denied, gated pixel, and clean WCAG markup', () => {
  const cleanHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Compliant Store | EU</title>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('consent', 'default', { ad_storage: 'denied', analytics_storage: 'denied' });
  </script>
  <script async src="https://www.googletagmanager.com/gtm.js?id=GTM-XXXX"></script>
  <script type="text/plain" data-cookiecategory="marketing">fbq('init', '12345');</script>
  <style>:focus-visible { outline: 2px solid #2563eb; }</style>
</head>
<body>
  <a href="#main-content">Skip to content</a>
  <main id="main-content">
    <h1>Welcome to Compliant Store</h1>
    <h2>Featured Products</h2>
    <img src="/hero.jpg" alt="Handcrafted leather bag">
    <form>
      <label for="email">Email</label>
      <input id="email" type="email">
      <button type="submit">Subscribe</button>
    </form>
  </main>
</body>
</html>`;

  const res = analyzeHtml({ url: 'https://clean-store.eu', html: cleanHtml, setCookies: [] });
  assert.equal(res.findings.length, 0);
  assert.equal(res.score, 100);
  assert.equal(res.grade, 'A');
});
