const { chromium } = require('playwright');
const fs = require('fs');

const BASE = 'https://chakho-customer-app.contactatsachinrajojha.workers.dev';
const OUT = 'artifacts/chakho-customer-ux';

const ROUTES = [
  '/', '/customer', '/cart', '/login',
  '/orders', '/profile/addresses', '/track'
];

fs.mkdirSync(OUT, { recursive: true });

const report = {
  target: BASE,
  generatedAt: new Date().toISOString(),
  mode: 'LIVE_READ_ONLY_REGRESSION',
  knownProblems: [],
  pages: [],
  findings: []
};

function known(id, name, status, evidence, limitation = '') {
  report.knownProblems.push({ id, name, status, evidence, limitation });
}

(async () => {
  const browser = await chromium.launch({ headless: true });

  for (const mode of [
    { name: 'desktop', viewport: { width: 1365, height: 900 } },
    { name: 'mobile', viewport: { width: 390, height: 844 },
      isMobile: true, hasTouch: true }
  ]) {
    const context = await browser.newContext(mode);

    for (const route of ROUTES) {
      const page = await context.newPage();
      page.setDefaultTimeout(10000);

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
            status: res.status(), url: res.url()
          });
        }
      });

      try {
        const response = await page.goto(BASE + route, {
          waitUntil: 'domcontentloaded',
          timeout: 30000
        });

        await page.waitForTimeout(1500);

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

        record.checks.inputs = await page.locator('input,textarea,select')
          .evaluateAll(nodes => nodes.filter(n => n.type !== 'hidden')
            .map(n => ({
              tag: n.tagName,
              type: n.type || '',
              name: n.name || '',
              placeholder: n.placeholder || '',
              labelled: !!(n.labels?.length || n.getAttribute('aria-label'))
            })));

        record.checks.brokenImages = await page.locator('img').evaluateAll(nodes =>
          nodes.filter(n => n.complete && n.naturalWidth === 0)
            .map(n => n.currentSrc || n.src)
        );

        const screenshot =
          `${OUT}/${mode.name}-${route.replaceAll('/', '_') || 'home'}.png`;

        await page.screenshot({
          path: screenshot, fullPage: true, animations: 'disabled'
        });
        record.checks.screenshot = screenshot;

        if (record.checks.horizontalOverflow) {
          report.findings.push({
            type: 'LAYOUT_OVERFLOW',
            severity: 'review', route, mode: mode.name
          });
        }

        const unlabelled = record.checks.inputs.filter(x => !x.labelled);
        if (unlabelled.length) {
          report.findings.push({
            type: 'INPUT_ACCESSIBILITY',
            severity: 'review', route, mode: mode.name,
            details: unlabelled
          });
        }

        if (record.checks.brokenImages.length) {
          report.findings.push({
            type: 'BROKEN_IMAGES',
            severity: 'review', route, mode: mode.name,
            details: record.checks.brokenImages
          });
        }

        if (record.pageErrors.length) {
          report.findings.push({
            type: 'JAVASCRIPT_ERROR',
            severity: 'confirmed', route, mode: mode.name,
            details: record.pageErrors
          });
        }

        if (record.badResponses.length) {
          report.findings.push({
            type: 'HTTP_ERROR',
            severity: 'investigate', route, mode: mode.name,
            details: record.badResponses
          });
        }

        // Safe navigation inspection on My Orders.
        if (route === '/orders' && mode.name === 'desktop') {
          const orderFood = page.locator('a').filter({
            hasText: /order food/i
          }).first();

          if (await orderFood.count()) {
            const href = await orderFood.getAttribute('href');
            report._orderFoodHref = href;

            if (href && href.startsWith('/')) {
              await orderFood.click();
              await page.waitForTimeout(1200);
              report._orderFoodResult = {
                href,
                finalUrl: page.url(),
                pathname: new URL(page.url()).pathname
              };
            }
          }
        }

        // Observe Google login initiation only. Never enter credentials.
        if (route === '/login' && mode.name === 'desktop') {
          const google = page.locator('button,a').filter({
            hasText: /google/i
          }).first();

          if (await google.count()) {
            const popupPromise = context.waitForEvent('page', {
              timeout: 4000
            }).catch(() => null);

            await google.click().catch(() => {});
            const popup = await popupPromise;
            await page.waitForTimeout(1500);

            const observed = popup || page;
            const authUrl = observed.url();
            const params = new URL(authUrl).searchParams;

            const redirectValues = [
              params.get('redirect_uri'),
              params.get('redirect_to'),
              params.get('redirect')
            ].filter(Boolean);

            report._googleLogin = {
              controlFound: true,
              observedUrl: authUrl,
              redirectValues,
              localhostDetected:
                /localhost|127\.0\.0\.1/i.test(
                  authUrl + ' ' + redirectValues.join(' ')
                )
            };

            if (report._googleLogin.localhostDetected) {
              report.findings.push({
                type: 'GOOGLE_LOGIN_LOCALHOST_REDIRECT',
                severity: 'confirmed',
                evidence: report._googleLogin
              });
            }
          } else {
            report._googleLogin = { controlFound: false };
          }
        }

      } catch (err) {
        record.navigationError = err.message;
        report.findings.push({
          type: 'PAGE_LOAD_FAILURE',
          severity: 'confirmed',
          route, mode: mode.name,
          details: err.message
        });
      }

      report.pages.push(record);

      console.log(
        `${mode.name}: ${route} — ${
          record.httpStatus || record.navigationError || 'loaded'
        }`
      );

      await page.close();
    }

    await context.close();
  }

  // Known customer problems: never guess when credentials are absent.
  const orderResult = report._orderFoodResult;

  if (orderResult) {
    known(
      'K1', 'My Orders → Order Food navigation',
      orderResult.pathname === '/customer' ? 'PASS_LINK_TARGET' : 'FAIL',
      orderResult
    );
  } else {
    known(
      'K1', 'My Orders → Order Food navigation',
      'BLOCKED_OR_NOT_FOUND',
      'No usable Order Food navigation was observed.'
    );
  }

  known(
    'K2', 'Second account green active-order indicator',
    'BLOCKED',
    'Requires two controlled authenticated customer accounts.'
  );

  known(
    'K3', 'Cart clears after successful UPI payment',
    'BLOCKED',
    'Requires isolated test account and verified Razorpay sandbox payment.'
  );

  known(
    'K4', 'Floating cart bar updates after checkout',
    'BLOCKED',
    'Requires authenticated cart and controlled successful checkout.'
  );

  if (report._googleLogin?.localhostDetected) {
    known(
      'K5', 'Google Login production redirect',
      'FAIL',
      report._googleLogin
    );
  } else if (report._googleLogin?.controlFound) {
    known(
      'K5', 'Google Login production redirect',
      'INCONCLUSIVE',
      report._googleLogin,
      'OAuth provider callback configuration must be verified.'
    );
  } else {
    known(
      'K5', 'Google Login production redirect',
      'NOT_FOUND',
      'Google login control was not detected on /login.'
    );
  }

  known(
    'K6', 'Place Order generic error',
    'BLOCKED',
    'Requires controlled test account, cart, valid address and sandbox payment.'
  );

  await browser.close();

  delete report._orderFoodHref;
  delete report._orderFoodResult;
  delete report._googleLogin;

  fs.writeFileSync(
    `${OUT}/report.json`, JSON.stringify(report, null, 2)
  );

  const counts = {};
  for (const f of report.findings) {
    counts[f.type] = (counts[f.type] || 0) + 1;
  }

  const summary = [
    '# Chakho Customer Journey Regression Audit',
    `Target: ${BASE}`,
    `Page checks: ${report.pages.length}`,
    `Additional findings: ${report.findings.length}`,
    '',
    '## Six known customer problems',
    ...report.knownProblems.map(p => {
      const evidence = typeof p.evidence === 'string'
        ? p.evidence
        : Object.entries(p.evidence || {})
            .map(([key, value]) => `${key}: ${value}`)
            .join('; ');
      return `- ${p.id} ${p.name}: **${p.status}** — ${evidence}`;
    }),
    '',
    '## Additional finding counts',
    ...Object.entries(counts).map(([k,v]) => `- ${k}: ${v}`),
    '',
    '## Safety limitations',
    '- No order was submitted.',
    '- No payment was made.',
    '- No account credentials were entered.',
    '- Authenticated cart/payment cases remain blocked.',
    '',
    'Full evidence: report.json and screenshots.'
  ].join('\n');

  fs.writeFileSync(`${OUT}/summary.md`, summary);

  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  }

  console.log(summary);
})().catch(err => {
  console.error(err);
  process.exit(1);
});
