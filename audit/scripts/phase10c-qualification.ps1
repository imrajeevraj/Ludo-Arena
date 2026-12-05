param([Parameter(Mandatory)][ValidateSet('native','web-benchmarks','traces')][string]$Scope)

$root = 'audit/phase-10C-ui-qualification/evidence'
$artifact = "$root/candidate/build-manifest.json"
$baseline = if ($Scope -eq 'web-benchmarks') { "$root/baseline/mobile-commercial.json" } else { "$root/baseline/android-commercial.json" }
$deadline = (Get-Date).AddMinutes(70)
do {
    $baselineReady = $false
    try {
        $prior = Get-Content -LiteralPath $baseline -Raw -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
        $baselineReady = $null -ne $prior.elapsedMs
    } catch { }
    if ($baselineReady -and (Test-Path -LiteralPath $artifact)) { break }
    Start-Sleep -Seconds 10
} while ((Get-Date) -lt $deadline)
if (-not ($baselineReady -and (Test-Path -LiteralPath $artifact))) { throw 'The retained benchmark or candidate manifest is unavailable' }
$commit = (Get-Content -LiteralPath $artifact -Raw | ConvertFrom-Json).sourceCommit

if ($Scope -eq 'web-benchmarks') {
    foreach ($platform in 'pwa','desktop','mobile') {
        $folder = if ($platform -eq 'pwa') { 'pwa' } else { 'web' }
        foreach ($edition in 'personal','commercial') {
            node audit/scripts/phase10c-dice-benchmark.mjs $platform $edition "dist/phase-10C/$folder/$edition/browser" "$root/candidate/$platform-$edition.json" $commit 100
            Write-Output "$platform $edition exit $LASTEXITCODE"
        }
    }
    exit
}

$env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android/Sdk'
$env:ANDROID_SERIAL = 'emulator-5554'
$adb = Join-Path $env:ANDROID_HOME 'platform-tools/adb.exe'
$avd = @(& $adb -s $env:ANDROID_SERIAL emu avd name)
if (!$avd.Count -or $avd[0] -ne 'LudoArena_API36_Phone') { throw 'The isolated QA emulator is unavailable' }

if ($Scope -eq 'native') {
    foreach ($edition in 'personal','commercial') {
        $title = (Get-Culture).TextInfo.ToTitleCase($edition)
        node audit/scripts/phase10c-dice-benchmark.mjs android $edition "dist/phase-10C/android/Ludo-Arena-$title-Refined.apk" "$root/candidate/android-$edition.json" $commit 100
        Write-Output "Android $edition benchmark exit $LASTEXITCODE"
    }

    $env:LUDO_QA_EVIDENCE = "$root/candidate"
    $env:LUDO_PHASE09_ANDROID_ARTIFACTS = 'phase-10C'
    $env:LUDO_UPGRADE_FROM_DIR = 'dist/phase-10B'
    foreach ($edition in 'personal','commercial') {
        $options = @('scripts/android/run-android-emulator-e2e.mjs','--phase09-native-upgrade','--phase09-background-cycles','--phase10c-pending-recovery')
        if ($edition -eq 'commercial') { $options += '--commercial' }
        node @options 2>&1 | Out-File "$root/candidate/$edition-upgrade-run.log" -Encoding utf8
        Write-Output "Android $edition lifecycle exit $LASTEXITCODE"
    }
}

$env:LUDO_QA_EVIDENCE = "$root/perfetto"
New-Item -ItemType Directory -Force $env:LUDO_QA_EVIDENCE | Out-Null
foreach ($cohort in 'baseline','candidate') {
    $env:LUDO_PHASE07E_ANDROID_ARTIFACTS = if ($cohort -eq 'baseline') { 'phase-10B' } else { 'phase-10C' }
    foreach ($edition in 'personal','commercial') {
        $env:LUDO_PROFILE_NAME = "phase10c-$cohort-$edition"
        $options = @('scripts/android/run-android-emulator-e2e.mjs','--phase07ef-profile','--players=6','--feedback','--phase09r-system-trace')
        if ($edition -eq 'commercial') { $options += '--commercial' }
        node @options 2>&1 | Out-File "$root/perfetto/$cohort-$edition-run.log" -Encoding utf8
        Write-Output "Android $cohort $edition trace exit $LASTEXITCODE"
    }
}
if (Test-Path 'dist/phase09r-traces/phase10c-*.perfetto-trace') {
    Copy-Item 'dist/phase09r-traces/phase10c-*.perfetto-trace' "$root/perfetto/performance"
    $env:PYTHONPATH = 'D:/Ludo/dist/phase09r-perfetto'
    python audit/scripts/analyze-phase09r-timeline.py "$root/perfetto/performance" "$root/perfetto/analysis.json" 'phase10c-*.perfetto-trace'
}
