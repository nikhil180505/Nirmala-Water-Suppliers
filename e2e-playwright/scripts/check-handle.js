const { chromium } = require('playwright');
const { execSync } = require('child_process');

(async () => {
  const browser = await chromium.launch({
    headless: false,
    channel: 'chrome',
    args: ['--start-maximized', '--window-position=0,0']
  });
  const context = await browser.newContext({ viewport: null });
  const page = await context.newPage();
  await page.goto('http://localhost:3000');
  
  try {
    const handles = execSync('powershell -Command "Get-Process chrome -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object Id, MainWindowTitle, MainWindowHandle | ConvertTo-Json"').toString();
    console.log('CHROME WINDOW HANDLES:', handles);
  } catch (e) {
    console.log('No handles found or error:', e.message);
  }
  
  await page.waitForTimeout(4000);
  await browser.close();
})();
