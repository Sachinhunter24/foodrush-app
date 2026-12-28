const { chromium } = require('playwright');
const fs = require('fs');

const BASE = 'https://chakho-customer-app.contactatsachinrajojha.workers.dev';
const ROUTES = [
  '/', '/customer', '/cart', '/login',
  '/orders', '/profile/addresses', '/track'
];

const out = 'artifacts/chakho-customer-ux';
fs.mkdirSync(out, { recursive: true });

const report = {
  target: BASE,
  generatedAt: new Date().toISOString(),
  mode: 'READ_ONLY_NO_ORDER_NO_PAYMENT',
  pages: [],
  findings: []
};

(async () => {
  const browser = await chromium.launch({ headless: true });

  for (const mode of [
    { name: 'desktop', viewport: { width: 1365, height: 900 } },
    { name: 'mobile', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
  ]) {
    const context = await browser.newContext(mode);
    const page = await context.newPage();

    page.setDefaultTimeout(10000);

    for (const route of ROUTES) {
      const record = {
        route,
        mode: mode.name,
        consoleErrors: [],
        pageErrors: [],
        failedRequests: [],
        badResponses: [],
        checks: {}
      };

      page.on('console', msg => {
        if (msg.type() === 'error') record.consoleErrors.push(msg.text());
      });
      page.on('pageerror', err => record.pageErrors.push(err.message));
      page.on('requestfailed', req => {
        record.failedRequests.push({
          url: req.url(),
          error: req.failure()?.errorText || 'failed'
        });
      });
      page.on('response', res => {
        if (res.status() >= 400) {
          record.badResponses.push({
            status: res.status(),
            url: res.url()
          });
        }
      });

      try {
        const response = await page.goto(BASE + route, {
          waitUntil: 'domcontentloaded',
          timeout: 30000
        });
        await page.waitForTimeout(1800);

        record.httpStatus = response?.status() ?? null;
        record.finalUrl = page.url();
        record.title = await page.title();

        record.checks.bodyVisible = await page.locator('body').isVisible();
        record.checks.bodyTextLength =
          (await page.locator('body').innerText().catch(() => '')).trim().length;

        record.checks.horizontalOverflow = await page.evaluate(() =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth + 2
        );

        record.checks.buttons = await page.locator('button').evaluateAll(nodes =>
          nodes.map(n => ({
            text: (n.innerText || n.getAttribute('aria-label') || '').trim(),
            disabled: n.disabled,
            visible: !!(n.offsetWidth || n.offsetHeight || n.getClientRects().length)
          }))
        );

        record.checks.links = await page.locator('a').evaluateAll(nodes =>
          nodes.map(n => ({
            text: (n.innerText || n.getAttribute('aria-label') || '').trim(),
            href: n.getAttribute('href')
          }))
        );

        record.checks.unlabelledInputs = await page.locator('input,textarea,select')
          .evaluateAll(nodes => nodes.filter(n => {
            if (n.type === 'hidden') return false;
            const id = n.id;
            return !n.labels?.length &&
              !n.getAttribute('aria-label') &&
              !(id && document.querySelector(`label[for="${CSS.escape(id)}"]`));
          }).map(n => ({ tag: n.tagName, type: n.type || '', name: n.name || '' })));

        record.checks.brokenImages = await page.locator('img').evaluateAll(nodes =>
          nodes.filter(n => n.complete && n.naturalWidth === 0)
            .map(n => n.currentSrc || n.src)
        );

        record.checks.screenshot =
          `${out}/${mode.name}-${route.replaceAll('/', '_') || 'home'}.png`;

        await page.screenshot({
          path: record.checks.screenshot,
          fullPage: true,
          animations: 'disabled'
        });

        if (record.checks.horizontalOverflow) {
          report.findings.push({
            type: 'LAYOUT_OVERFLOW',
            severity: 'review',
            route, mode: mode.name
          });
        }
        if (record.checks.unlabelledInputs.length) {
          report.findings.push({
            type: 'INPUT_ACCESSIBILITY',
            severity: 'review',
            route, mode: mode.name,
            details: record.checks.unlabelledInputs
          });
        }
        if (record.checks.brokenImages.length) {
          report.findings.push({
            type: 'BROKEN_IMAGES',
            severity: 'review',
            route, mode: mode.name,
            details: record.checks.brokenImages
          });
        }
        if (record.pageErrors.length) {
          report.findings.push({
            type: 'JAVASCRIPT_ERROR',
            severity: 'confirmed',
            route, mode: mode.name,
            details: record.pageErrors
          });
        }
        if (record.badResponses.length) {
          report.findings.push({
            type: 'HTTP_ERROR',
            severity: 'investigate',
            route, mode: mode.name,
            details: record.badResponses
          });
        }
      } catch (e) {
        record.navigationError = e.message;
        report.findings.push({
          type: 'PAGE_LOAD_FAILURE',
          severity: 'confirmed',
          route, mode: mode.name,
          details: e.message
        });
      }

      report.pages.push(record);
      console.log(`${mode.name}: ${route} — ${record.httpStatus || record.navigationError || 'loaded'}`);
      page.removeAllListeners();
    }
    await context.close();
  }

  await browser.close();

  fs.writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2));

  const counts = {};
  for (const f of report.findings) counts[f.type] = (counts[f.type] || 0) + 1;

  const summary = [
    '# Chakho Customer UX Audit',
    `Target: ${BASE}`,
    `Pages checked: ${report.pages.length}`,
    `Findings: ${report.findings.length}`,
    '',
    '## Finding counts',
    ...Object.entries(counts).map(([k,v]) => `- ${k}: ${v}`),
    '',
    '## Scope limitations',
    '- No login credentials were used.',
    '- No buttons or checkout forms were submitted.',
    '- No order or payment was created.',
    '- Authenticated and transactional flows need a separate controlled test.',
    '',
    'See report.json and screenshots for evidence.'
  ].join('\n');

  fs.writeFileSync(`${out}/summary.md`, summary);
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  }
  console.log(summary);
})().catch(err => {
  console.error(err);
  process.exit(1);
});
