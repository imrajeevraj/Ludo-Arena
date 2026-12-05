param(
    [Parameter(Mandatory)][string]$Invocation,
    [Parameter(Mandatory)][string]$Output,
    [ValidateRange(60, 3600)][int]$SampleIntervalSeconds = 300,
    [switch]$RoleBreakdown,
    [switch]$Once
)

$ErrorActionPreference = 'Stop'
$soak = Get-Content -Raw -LiteralPath $Invocation | ConvertFrom-Json
$owner = Get-Process -Id $soak.pid -ErrorAction Stop
$recordedStart = [DateTimeOffset]::Parse($soak.startedAt)
if ($owner.ProcessName -ne 'node' -or
    [Math]::Abs(([DateTimeOffset]$owner.StartTime - $recordedStart).TotalSeconds) -gt 10) {
    throw 'The running process does not match the recorded QA invocation.'
}

$nextSample = [DateTimeOffset]::UtcNow
while ($true) {
    $current = Get-Process -Id $owner.Id -ErrorAction SilentlyContinue
    if (!$current -or $current.StartTime -ne $owner.StartTime) {
        break
    }
    if ([DateTimeOffset]::UtcNow -ge $nextSample) {
        $children = Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId |
            Group-Object -Property ParentProcessId -AsHashTable
        $queue = [System.Collections.Generic.Queue[int]]::new()
        $queue.Enqueue($current.Id)
        $sampled = while ($queue.Count) {
            $processId = $queue.Dequeue()
            $process = Get-Process -Id $processId -ErrorAction SilentlyContinue
            if ($process) {
                $process
                foreach ($child in $children[[uint32]$processId]) {
                    $queue.Enqueue($child.ProcessId)
                }
            }
        }
        $sample = [ordered]@{
            observedAt = [DateTimeOffset]::UtcNow.ToString('o')
            sourceCommit = $soak.sourceCommit
            archiveSha256 = $soak.archiveSha256
            elapsedMs = [Math]::Round(([DateTimeOffset]::UtcNow - $recordedStart).TotalMilliseconds)
            processCount = @($sampled).Count
            processNames = @($sampled | Select-Object -ExpandProperty ProcessName -Unique)
            workingSetBytes = ($sampled | Measure-Object -Property WorkingSet64 -Sum).Sum
            privateMemoryBytes = ($sampled | Measure-Object -Property PrivateMemorySize64 -Sum).Sum
        }
        if ($RoleBreakdown) {
            $roles = foreach ($process in $sampled) {
                $role = $process.ProcessName
                if ($role -eq 'chrome-headless-shell') {
                    $command = Get-CimInstance Win32_Process -Filter "ProcessId=$($process.Id)" -Property CommandLine
                    $role = if ($command.CommandLine -match '--type=([a-z-]+)') { $Matches[1] }
                    else { 'browser' }
                }
                [pscustomobject]@{
                    role = $role
                    workingSetBytes = $process.WorkingSet64
                    privateMemoryBytes = $process.PrivateMemorySize64
                }
            }
            $sample.roles = @($roles | Group-Object -Property role | ForEach-Object {
                [ordered]@{
                    role = $_.Name
                    count = $_.Count
                    workingSetBytes = ($_.Group | Measure-Object -Property workingSetBytes -Sum).Sum
                    privateMemoryBytes = ($_.Group | Measure-Object -Property privateMemoryBytes -Sum).Sum
                }
            })
        }
        $sample | ConvertTo-Json -Compress | Add-Content -LiteralPath $Output -Encoding utf8
        if ($Once) { break }
        $nextSample = [DateTimeOffset]::UtcNow.AddSeconds($SampleIntervalSeconds)
    }
    Start-Sleep -Seconds 30
}
