const { chromium } = require('playwright');

(async () => {
  try {
    console.log('Testing Playwright Chromium browser launch...');
    const browser = await chromium.launch({
      headless: false,
      args: ['--start-maximized', '--window-position=0,0']
    });
    console.log('Chromium launched successfully! Version:', browser.version());
    const page = await browser.newPage();
    await page.goto('http://localhost:3000');
    console.log('Page loaded in Chromium! Title:', await page.title());
    await page.waitForTimeout(3000);
    await browser.close();
    console.log('Chromium test completed.');
  } catch (err) {
    console.error('Chromium launch error:', err);
  }
})();
