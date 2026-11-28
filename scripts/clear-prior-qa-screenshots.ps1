$ErrorActionPreference = "Stop"
$workspace = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$relativeTargets = @(
  ".vibe-ui/evidence",
  "artifacts/qa-2016",
  "artifacts/qa-960",
  "artifacts/ui-ux-audit",
  "screenshots",
  "e2e-playwright/test-results"
)
$extensions = @(".png", ".jpg", ".jpeg", ".webp", ".gif")
$removedCount = 0
$removedBytes = 0L

function Assert-PathWithin($base, $candidate) {
  $baseFull = [IO.Path]::GetFullPath($base).TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
  $candidateFull = [IO.Path]::GetFullPath($candidate)
  if (-not $candidateFull.StartsWith($baseFull, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Refusing to touch a path outside the approved directory: $candidateFull"
  }
}

foreach ($relativeTarget in $relativeTargets) {
  $target = Join-Path $workspace $relativeTarget
  if (-not (Test-Path -LiteralPath $target)) { continue }
  $resolvedTarget = (Resolve-Path -LiteralPath $target).Path
  Assert-PathWithin $workspace $resolvedTarget

  $images = Get-ChildItem -LiteralPath $resolvedTarget -Recurse -File | Where-Object { $extensions -contains $_.Extension.ToLowerInvariant() }
  foreach ($image in $images) {
    $resolvedImage = (Resolve-Path -LiteralPath $image.FullName).Path
    Assert-PathWithin $resolvedTarget $resolvedImage
    $removedBytes += $image.Length
    Remove-Item -LiteralPath $resolvedImage -Force
    $removedCount++
  }
}

Write-Output ("Removed {0} QA screenshot images ({1:N2} MB). Kept reports, source files, and app assets." -f $removedCount, ($removedBytes / 1MB))
