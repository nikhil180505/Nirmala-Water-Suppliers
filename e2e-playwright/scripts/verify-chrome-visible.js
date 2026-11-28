const { chromium } = require('@playwright/test');
const { execSync } = require('child_process');
const path = require('path');

(async () => {
  console.log('--- Launching Chrome via Playwright ---');
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: false,
    args: ['--start-maximized', '--window-position=0,0', '--new-window']
  });

  const context = await browser.newContext({
    viewport: null
  });
  const page = await context.newPage();

  console.log('Navigating to http://localhost:3000/login?redirect=/admin ...');
  await page.goto('http://localhost:3000/login?redirect=/admin');
  await page.bringToFront();

  console.log('Calling focus-browser.ps1 to bring Chrome window to the absolute front...');
  if (process.platform === 'win32') {
    try {
      execSync('powershell -ExecutionPolicy Bypass -File scripts/focus-browser.ps1', {
        cwd: path.resolve(__dirname, '..'),
        stdio: 'inherit'
      });
    } catch (err) {
      console.error('Focus script error:', err);
    }
  }

  console.log('Chrome is open and focused on the screen.');
  console.log('Holding open for 15 seconds to confirm...');
  await page.waitForTimeout(15000);

  await browser.close();
  console.log('Done.');
})();
