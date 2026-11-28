$code = @'
using System;
using System.Text;
using System.Runtime.InteropServices;

public class WindowHelper {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern void SwitchToThisWindow(IntPtr hWnd, bool fAltTab);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

  public static void ForceForeground(IntPtr hWnd) {
    ShowWindowAsync(hWnd, 3); // SW_MAXIMIZE
    SetWindowPos(hWnd, new IntPtr(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040); // TOPMOST
    SetWindowPos(hWnd, new IntPtr(-2), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040); // NOTOPMOST
    SetForegroundWindow(hWnd);
    SwitchToThisWindow(hWnd, true);
  }

  public static int BringAllChromeWindowsToFront() {
    int count = 0;
    EnumWindows((hWnd, lParam) => {
      if (!IsWindowVisible(hWnd)) return true;
      StringBuilder className = new StringBuilder(256);
      GetClassName(hWnd, className, 256);
      string cls = className.ToString();
      if (cls == "Chrome_WidgetWin_1") {
        ForceForeground(hWnd);
        count++;
      }
      return true;
    }, IntPtr.Zero);
    return count;
  }
}
'@

if (-not ([System.Management.Automation.PSTypeName]'WindowHelper').Type) {
  Add-Type -TypeDefinition $code
}

$focused = [WindowHelper]::BringAllChromeWindowsToFront()
if ($focused -eq 0) {
  $targets = Get-Process -Name chrome, brave -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 }
  foreach ($t in $targets) {
    [WindowHelper]::ForceForeground($t.MainWindowHandle)
  }
}
