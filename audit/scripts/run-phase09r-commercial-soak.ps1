$ErrorActionPreference = 'Stop'
Set-Location (Resolve-Path (Join-Path $PSScriptRoot '../..'))

$evidence = 'audit/phase-09-r/evidence/artifacts/commercial-final-soak-invocation.json'
$candidate = Get-Content -Raw -LiteralPath $evidence | ConvertFrom-Json
$output = 'dist/phase09r-commercial-offline-retry'
New-Item -ItemType Directory -Force $output | Out-Null
$invocation = "$output/invocation.json"
if (Test-Path -LiteralPath $invocation) { throw 'This retry already has an invocation.' }
$node = (Resolve-Path 'dist/phase08-node22/node_modules/node/bin/node.exe').Path
$env:PLAYWRIGHT_BROWSERS_PATH = (Resolve-Path 'dist/phase09-browsers').Path
$env:LUDO_QA_WEB_ROOT = 'dist/phase09r-final-web'
$archive = "$env:LUDO_QA_WEB_ROOT/LudoArena-1.0.0-beta.1-commercial-web-pwa.zip"
$manifest = "$env:LUDO_QA_WEB_ROOT/commercial/browser/ngsw.json"
$sha = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
$manifestSha = (Get-FileHash -LiteralPath $manifest -Algorithm SHA256).Hash.ToLowerInvariant()
if ($sha -ne $candidate.archiveSha256 -or $manifestSha -ne $candidate.manifestSha256) {
    throw 'The retry source does not match the verified Commercial candidate.'
}

Add-Type -TypeDefinition @'
using System.Runtime.InteropServices;
public static class LudoQualificationPower {
    [DllImport("kernel32.dll")]
    public static extern uint SetThreadExecutionState(uint flags);
}
'@

$log = "$output/soak.ndjson"
$process = $null
$exitCode = $null
$failure = $null
try {
    # Prevent idle system sleep only while this qualification process is running.
    if ([LudoQualificationPower]::SetThreadExecutionState(2147483649) -eq 0) {
        throw 'The operating system did not grant the temporary execution-state request.'
    }
    $runner = @{
        FilePath = $node
        ArgumentList = @('scripts/release/run-web-soak.mjs', 'commercial', 'offline', '28800', $log)
        WorkingDirectory = (Get-Location).Path
        WindowStyle = 'Hidden'
        RedirectStandardOutput = "$output/runner.out"
        RedirectStandardError = "$output/runner.err"
    }
    $process = Start-Process @runner -PassThru
    [ordered]@{
        edition = 'commercial'
        mode = 'offline'
        durationSeconds = 28800
        startedAt = $process.StartTime.ToString('o')
        pid = $process.Id
        archiveSha256 = $sha
        manifestSha256 = $manifestSha
        sourceCommit = $candidate.sourceCommit
        log = $log
        launchMethod = 'One-time Windows scheduled task with a temporary system-awake request'
    } | ConvertTo-Json | Set-Content -Encoding utf8 -LiteralPath $invocation
    $sampler = @{
        FilePath = "$PSHOME/powershell.exe"
        ArgumentList = @('-NoProfile', '-NonInteractive', '-File', 'audit/scripts/sample-phase09r-soak-memory.ps1',
                         '-Invocation', $invocation, '-Output', "$output/process-memory.ndjson",
                         '-RoleBreakdown', '-SampleIntervalSeconds', '300')
        WorkingDirectory = (Get-Location).Path
        WindowStyle = 'Hidden'
        RedirectStandardOutput = "$output/memory.out"
        RedirectStandardError = "$output/memory.err"
    }
    Start-Process @sampler
    $process.WaitForExit()
    $exitCode = $process.ExitCode
} catch {
    $failure = $_.Exception.Message
    throw
} finally {
    [void][LudoQualificationPower]::SetThreadExecutionState(2147483648)
    [ordered]@{
        observedAt = (Get-Date -Format o)
        pid = if ($process) { $process.Id } else { $null }
        exitCode = $exitCode
        launcherError = $failure
    } | ConvertTo-Json | Set-Content -Encoding utf8 -LiteralPath "$output/launcher-result.json"
}
exit $exitCode
