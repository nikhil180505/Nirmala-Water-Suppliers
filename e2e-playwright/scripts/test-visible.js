const { chromium } = require('playwright');
const path = require('path');
const os = require('os');

(async () => {
  const tempDir = path.join(os.tmpdir(), 'brave-visible-test-' + Date.now());
  console.log('Launching visible persistent context in Playwright Chromium...');
  const context = await chromium.launchPersistentContext(tempDir, {
    headless: false,
    viewport: null, // use native window size
    args: ['--start-maximized', '--new-window']
  });

  const page = context.pages()[0] || await context.newPage();
  await page.goto('http://localhost:3000');
  console.log('Opened page:', await page.title());
  console.log('Waiting 5 seconds...');
  await page.waitForTimeout(5000);
  await context.close();
  console.log('Done!');
})();
