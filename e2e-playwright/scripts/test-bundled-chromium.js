const { chromium } = require('playwright');

(async () => {
  try {
    console.log('Testing bundled Chromium launch...');
    const browser = await chromium.launch({ headless: false });
    console.log('Bundled Chromium launched successfully! Version:', browser.version());
    const page = await browser.newPage();
    await page.goto('http://localhost:3000');
    console.log('Page loaded successfully! Title:', await page.title());
    await page.waitForTimeout(2000);
    await browser.close();
    console.log('Test finished.');
  } catch (err) {
    console.error('Chromium launch error:', err);
  }
})();
