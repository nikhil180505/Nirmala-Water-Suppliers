$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$EnvFile = Join-Path $Root '.env'
if (Test-Path $EnvFile) {
  Get-Content $EnvFile | ForEach-Object {
    $line = $_.Trim()
    if ($line -and -not $line.StartsWith('#') -and $line.Contains('=')) {
      $parts = $line -split '=', 2
      $name = $parts[0].Trim()
      $value = $parts[1].Trim().Trim('"').Trim("'")
      if ($name) { Set-Item -Path "Env:$name" -Value $value }
    }
  }
}

if (-not $env:E2E_BASE_URL) { $env:E2E_BASE_URL = 'http://localhost:3000' }
Write-Host "Target app: $env:E2E_BASE_URL" -ForegroundColor Cyan
Write-Host 'Chrome will open visibly. Keep the application and database running.' -ForegroundColor Cyan
npx playwright test --headed --project=chrome
$TestExitCode = $LASTEXITCODE

try { & (Join-Path $PSScriptRoot 'package-evidence.ps1') } catch { Write-Warning "Evidence ZIP could not be created: $_" }
exit $TestExitCode
