$ErrorActionPreference = 'Stop'
$apiOrigin = 'https://backend-xi-two-99.vercel.app'
$backendDir = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path "$backendDir\.vercel\project.json")) {
    $backendDir = Resolve-Path (Join-Path $PSScriptRoot '..')
}

function Invoke-VercelCli {
    param(
        [Parameter(Mandatory = $true)][string[]]$Arguments,
        [string]$StdIn = $null,
        [string]$WorkingDirectory = $backendDir
    )

    $cmd = Get-Command 'vercel.cmd' -ErrorAction SilentlyContinue
    $vercelCmd = if ($cmd) { $cmd.Source } else { "$env:APPDATA\npm\vercel.cmd" }
    if (-not (Test-Path $vercelCmd)) {
        throw "Vercel CLI (vercel.cmd) was not found in PATH or at $env:APPDATA\npm\vercel.cmd."
    }

    $psi = [System.Diagnostics.ProcessStartInfo]::new()
    $psi.FileName = $vercelCmd
    $psi.Arguments = ($Arguments | ForEach-Object {
        if ($_ -match '[\s"]') { '"{0}"' -f ($_ -replace '"', '\"') } else { $_ }
    }) -join ' '
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.RedirectStandardInput = ($null -ne $StdIn)
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    if ($WorkingDirectory) { $psi.WorkingDirectory = $WorkingDirectory }

    $proc = [System.Diagnostics.Process]::new()
    $proc.StartInfo = $psi
    [void]$proc.Start()

    if ($null -ne $StdIn) {
        $proc.StandardInput.Write($StdIn)
        $proc.StandardInput.Close()
    }

    $stdoutTask = $proc.StandardOutput.ReadToEndAsync()
    $stderrTask = $proc.StandardError.ReadToEndAsync()
    $proc.WaitForExit()
    [void][System.Threading.Tasks.Task]::WaitAll($stdoutTask, $stderrTask)

    return [PSCustomObject]@{
        ExitCode = $proc.ExitCode
        StdOut   = $stdoutTask.Result
        StdErr   = $stderrTask.Result
    }
}

$tokenBytes = [byte[]]::new(32)
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($tokenBytes)
$rng.Dispose()
$bootstrapToken = [Convert]::ToBase64String($tokenBytes).TrimEnd('=').Replace('+','-').Replace('/','_')
$tokenAddAttempted = $false
$creationSucceeded = $false
$adminAlreadyExisted = $false
$securePassword = $null
$passwordPointer = [IntPtr]::Zero
$password = $null
$json = $null
$headers = $null
$phone = $null

try {
    if ($env:BOOTSTRAP_ADMIN_PHONE) {
        $phone = $env:BOOTSTRAP_ADMIN_PHONE.Trim()
    } else {
        $phone = Read-Host 'NWS owner admin phone number'
    }

    if ($env:BOOTSTRAP_ADMIN_PASSWORD) {
        $securePassword = ConvertTo-SecureString $env:BOOTSTRAP_ADMIN_PASSWORD -AsPlainText -Force
    } else {
        $securePassword = Read-Host 'Admin password (12-128 characters)' -AsSecureString
    }

    if ($phone -notmatch '^(\+?[1-9][0-9\s().-]{7,19})$') { throw 'Enter a valid phone number with country code.' }
    if ($securePassword.Length -lt 12 -or $securePassword.Length -gt 128) { throw 'Password length must be 12-128 characters.' }

    $checkEnv = Invoke-VercelCli -Arguments @('env', 'ls', 'production')
    if ($checkEnv.ExitCode -ne 0) {
        throw "Could not verify Production variable list. $($checkEnv.StdErr.Trim())"
    }
    if ($checkEnv.StdOut -match '\bADMIN_BOOTSTRAP_TOKEN\b') {
        throw 'A bootstrap token already exists in Vercel Production; stopping safely.'
    }

    $tokenAddAttempted = $true
    Write-Host 'Adding temporary ADMIN_BOOTSTRAP_TOKEN to Vercel Production...'
    $addRes = Invoke-VercelCli -Arguments @('env', 'add', 'ADMIN_BOOTSTRAP_TOKEN', 'production', '--type', 'secret', '--yes') -StdIn $bootstrapToken
    if ($addRes.ExitCode -ne 0) {
        throw "Could not add the temporary bootstrap token. $($addRes.StdErr.Trim())"
    }

    Write-Host 'Deploying backend to Production with bootstrap token enabled...'
    $deployRes = Invoke-VercelCli -Arguments @('deploy', '--prod', '--yes')
    if ($deployRes.ExitCode -ne 0) {
        throw "Bootstrap deployment failed. $($deployRes.StdErr.Trim())"
    }

    $passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
    $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
    $json = ConvertTo-Json -Compress -InputObject @{ phone = $phone; password = $password }
    $headers = @{ Authorization = "Bearer $bootstrapToken" }

    Write-Host 'Calling /api/admin-bootstrap...'
    try {
        $created = Invoke-RestMethod -Method Post -Uri "$apiOrigin/api/admin-bootstrap" -Headers $headers -ContentType 'application/json' -Body $json
        if ($created.success) {
            $creationSucceeded = $true
            Write-Host 'Bootstrap endpoint confirmed account creation.'
        } else {
            throw 'Production bootstrap did not report success.'
        }
    } catch {
        $statusCode = $_.Exception.Response.StatusCode.value__
        if ($statusCode -eq 409) {
            $adminAlreadyExisted = $true
            Write-Host 'Note: An admin account already exists in production.'
        } else {
            throw $_
        }
    }

    Write-Host 'Configuring the active 6000 L Drinking/Potable price through the authenticated pricing API...'
    $loginJson = ConvertTo-Json -Compress -InputObject @{ identifier = $phone; password = $password }
    $login = Invoke-RestMethod -Method Post -Uri "$apiOrigin/api/auth/login" -ContentType 'application/json' -Body $loginJson
    if (-not $login.success -or $login.data.user.role -ne 'ADMIN') { throw 'Pricing configuration requires a successful ADMIN login.' }
    $apiHeaders = @{ Authorization = "Bearer $($login.data.accessToken)" }
    $capacities = (Invoke-RestMethod -Method Get -Uri "$apiOrigin/api/tankers/capacities" -Headers $apiHeaders).data
    $waterTypes = (Invoke-RestMethod -Method Get -Uri "$apiOrigin/api/tankers/water-types" -Headers $apiHeaders).data
    $capacity = @($capacities | Where-Object { $_.liters -eq 6000 -and $_.isActive }) | Select-Object -First 1
    $waterType = @($waterTypes | Where-Object { $_.name -eq 'Drinking/Potable' -and $_.isActive }) | Select-Object -First 1
    if (-not $capacity -or -not $waterType) { throw 'Active 6000 L and Drinking/Potable lookup values were not found.' }
    $rules = (Invoke-RestMethod -Method Get -Uri "$apiOrigin/api/tankers/pricing" -Headers $apiHeaders).data
    $rule = @($rules | Where-Object { $_.capacityId -eq $capacity.id -and $_.waterTypeId -eq $waterType.id }) | Select-Object -First 1
    $priceBody = @{ tankerPrice = 800; deliveryCharge = 0; isActive = $true }
    if ($rule) {
        $priceJson = ConvertTo-Json -Compress -InputObject $priceBody
        $savedRule = Invoke-RestMethod -Method Put -Uri "$apiOrigin/api/tankers/pricing/$($rule.id)" -Headers $apiHeaders -ContentType 'application/json' -Body $priceJson
    } else {
        $priceBody.Remove('isActive')
        $priceBody.capacityId = $capacity.id
        $priceBody.waterTypeId = $waterType.id
        $priceJson = ConvertTo-Json -Compress -InputObject $priceBody
        $savedRule = Invoke-RestMethod -Method Post -Uri "$apiOrigin/api/tankers/pricing" -Headers $apiHeaders -ContentType 'application/json' -Body $priceJson
    }
    $quote = (Invoke-RestMethod -Method Get -Uri "$apiOrigin/api/tankers/pricing/quote?capacityId=$($capacity.id)&waterTypeId=$($waterType.id)").data
    if ([decimal]$quote.tankerPrice -ne 800 -or [decimal]$quote.deliveryCharge -ne 0 -or [decimal]$quote.totalAmount -ne 800) {
        throw 'The public pricing quote did not confirm INR 800 tanker price and INR 0 delivery charge.'
    }
    Write-Host 'Pricing API confirmed 6000 L Drinking/Potable: INR 800 tanker price, INR 0 delivery charge.'
} finally {
    if ($passwordPointer -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
        $passwordPointer = [IntPtr]::Zero
    }
    $password = $null; $json = $null; $headers = $null; $bootstrapToken = $null
    [Array]::Clear($tokenBytes, 0, $tokenBytes.Length)

    if ($tokenAddAttempted) {
        Write-Host 'Cleaning up temporary ADMIN_BOOTSTRAP_TOKEN from Production...'
        $rmRes = Invoke-VercelCli -Arguments @('env', 'rm', 'ADMIN_BOOTSTRAP_TOKEN', 'production', '--yes')

        Write-Host 'Running cleanup production deployment to revoke function environment token...'
        $cleanDeploy = Invoke-VercelCli -Arguments @('deploy', '--prod', '--yes')

        $finalCheck = Invoke-VercelCli -Arguments @('env', 'ls', 'production')
        if ($finalCheck.StdOut -match '\bADMIN_BOOTSTRAP_TOKEN\b' -or $cleanDeploy.ExitCode -ne 0) {
            throw 'CRITICAL CLEANUP FAILURE: ADMIN_BOOTSTRAP_TOKEN remains in Vercel or cleanup deployment failed. Check Vercel console immediately.'
        }
        Write-Host 'Temporary token removed; cleanup deployment completed successfully.'
    }
    if (-not $creationSucceeded -and -not $adminAlreadyExisted -and $securePassword) {
        $securePassword.Dispose()
    }
}

try {
    Write-Host 'Verifying live login with administrator credentials...'
    $passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
    $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
    $json = ConvertTo-Json -Compress -InputObject @{ identifier = $phone; password = $password }
    $login = Invoke-RestMethod -Method Post -Uri "$apiOrigin/api/auth/login" -ContentType 'application/json' -Body $json
    if (-not $login.success -or $login.data.user.role -ne 'ADMIN') { throw 'Live login did not return an ADMIN session.' }

    $headers = @{ Authorization = "Bearer $($login.data.accessToken)" }
    $dashboard = Invoke-RestMethod -Method Get -Uri "$apiOrigin/api/admin/dashboard" -Headers $headers
    if (-not $dashboard.success) { throw 'Authenticated admin dashboard API check failed.' }
    Write-Host 'Live login and authenticated admin dashboard API verified.'

    $anonymousDenied = $false
    try { Invoke-RestMethod -Method Get -Uri "$apiOrigin/api/admin/dashboard" | Out-Null }
    catch { $anonymousDenied = ([int]$_.Exception.Response.StatusCode -in @(401, 403)) }
    if (-not $anonymousDenied) { throw 'Admin API did not deny an unauthenticated request.' }
    Write-Host 'Unauthenticated admin API request correctly denied.'

    $front = Invoke-WebRequest -Uri 'https://web-five-amber-51.vercel.app/admin' -UseBasicParsing
    if ($front.StatusCode -ne 200) { throw 'Frontend /admin route did not return HTTP 200.' }
    Write-Host 'Frontend /admin route returned HTTP 200.'
} finally {
    if ($passwordPointer -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
        $passwordPointer = [IntPtr]::Zero
    }
    if ($securePassword) { $securePassword.Dispose() }
    $password = $null; $json = $null; $headers = $null; $phone = $null
}
