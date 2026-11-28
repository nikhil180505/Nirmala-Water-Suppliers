const { chromium } = require('playwright');

(async () => {
  try {
    console.log('Testing msedge channel launch...');
    const browser = await chromium.launch({ headless: false, channel: 'msedge' });
    console.log('Edge launched successfully! Version:', browser.version());
    const page = await browser.newPage();
    await page.goto('http://localhost:3000');
    console.log('Page loaded successfully! Title:', await page.title());
    await page.waitForTimeout(2000);
    await browser.close();
    console.log('Test finished.');
  } catch (err) {
    console.error('Edge launch error:', err);
  }
})();
