$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root
$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$zip = Join-Path $Root "playwright-evidence-$timestamp.zip"
$items = @()
foreach ($name in @('test-results', 'playwright-report')) {
  $candidate = Join-Path $Root $name
  if (Test-Path $candidate) { $items += $candidate }
}
if ($items.Count -eq 0) { throw 'No test-results or report folders found. Run the tests first.' }
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path $items -DestinationPath $zip -Force
Write-Host "Evidence ZIP created: $zip" -ForegroundColor Green
