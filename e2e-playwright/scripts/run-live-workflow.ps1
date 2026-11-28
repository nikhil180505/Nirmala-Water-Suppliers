$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$Backend = Join-Path $Root 'backend'
$E2E = Join-Path $Root 'e2e-playwright'
$RunId = [guid]::NewGuid().ToString('N').Substring(0, 12)
$PhoneTail = (Get-Random -Minimum 100000000 -Maximum 999999999).ToString()
$AdminPhone = "+919$PhoneTail"
$RandomBytes = New-Object byte[] 24
$Rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$Rng.GetBytes($RandomBytes)
$AdminPassword = ([Convert]::ToBase64String($RandomBytes).Replace('+', 'A').Replace('/', 'B').TrimEnd('=') + '!aA9')
$TestExitCode = 1
$CleanupNeeded = $false

try {
  Push-Location $Backend
  $env:BOOTSTRAP_ADMIN_PHONE = $AdminPhone
  $env:BOOTSTRAP_ADMIN_PASSWORD = $AdminPassword
  $env:E2E_RUN_ID = $RunId
  $env:E2E_TEMP_ADMIN_CONFIRM = "CREATE-ADMIN-$RunId"
  $CleanupNeeded = $true
  & cmd.exe /d /c 'vercel env run -e production -- node scripts/create-temp-e2e-admin.cjs'
  if ($LASTEXITCODE -ne 0) { throw 'Temporary production admin creation failed.' }
  Pop-Location

  $env:E2E_BASE_URL = 'https://web-five-amber-51.vercel.app'
  $env:E2E_ADMIN_EMAIL = $AdminPhone
  $env:E2E_ADMIN_PASSWORD = $AdminPassword
  $env:E2E_RUN_ID = $RunId
  $env:E2E_ALLOW_LIVE_PRODUCTION = '1'
  $env:E2E_SYNTHETIC_FIXTURE_APPROVAL = '1'
  $env:E2E_MANUAL_ADMIN = '1'
  Push-Location $E2E
  & cmd.exe /d /c 'vercel env run -e production --project prj_YoOlXG6Z1DwcR2Hd6y6fU9EZXVg1 -- npx playwright test tests/full-workflow.spec.ts --project=chrome --headed'
  $TestExitCode = $LASTEXITCODE
  Pop-Location
}
catch {
  Write-Error $_
  $TestExitCode = 1
}
finally {
  if ($CleanupNeeded) {
    $env:E2E_RUN_ID = $RunId
    $env:E2E_CLEANUP_CONFIRM = "CLEANUP-$RunId"
    $env:E2E_TEMP_ADMIN_PHONE = $AdminPhone
    $env:E2E_TEMP_ADMIN_CLEANUP_CONFIRM = "CLEANUP-ADMIN-$RunId"
    Push-Location $Backend
    & cmd.exe /d /c 'vercel env run -e production -- node scripts/cleanup-e2e-run.mjs'
    $CleanupExitCode = $LASTEXITCODE
    Pop-Location
    if ($CleanupExitCode -ne 0) {
      Write-Error 'Production cleanup failed. Check the exact E2E run before any further cleanup.'
      $TestExitCode = 1
    }
  }

  @('BOOTSTRAP_ADMIN_PHONE','BOOTSTRAP_ADMIN_PASSWORD','E2E_ADMIN_EMAIL','E2E_ADMIN_PASSWORD','E2E_RUN_ID','E2E_CLEANUP_CONFIRM','E2E_ALLOW_LIVE_PRODUCTION','E2E_SYNTHETIC_FIXTURE_APPROVAL','E2E_MANUAL_ADMIN','E2E_TEMP_ADMIN_PHONE','E2E_TEMP_ADMIN_CLEANUP_CONFIRM') | ForEach-Object {
    Remove-Item -Path "Env:$_" -ErrorAction SilentlyContinue
  }
  $Rng.Dispose()
}

exit $TestExitCode
