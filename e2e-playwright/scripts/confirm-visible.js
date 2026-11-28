const { chromium } = require('playwright');
const { exec } = require('child_process');

(async () => {
  console.log('\n======================================================================');
  console.log('>>> LAUNCHING VISIBLE CHROME BROWSER DIRECTLY ON YOUR SCREEN <<<');
  console.log('======================================================================\n');

  const browser = await chromium.launch({
    headless: false,
    channel: 'chrome',
    args: ['--start-maximized', '--window-position=0,0']
  });

  const context = await browser.newContext();
  const page = await context.newPage();
  await page.bringToFront();

  // Force Windows to bring the Chrome window to the absolute foreground
  try {
    exec(`powershell -Command "$w = (Get-Process chrome -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -ExpandProperty MainWindowHandle -First 1); if ($w) { Add-Type -MemberDefinition '[DllImport(\\"user32.dll\\")] public static extern bool SetForegroundWindow(IntPtr hWnd);' -Name Win32 -Namespace Win32; [Win32.Win32]::SetForegroundWindow([IntPtr]$w) }"`);
  } catch {}

  await page.goto('http://localhost:3000');
  console.log('Navigated to http://localhost:3000.');
  console.log('Keeping Chrome open for 25 seconds for visual confirmation...');
  await page.waitForTimeout(25000);
  await browser.close();
  console.log('Visual test completed.');
})();
