param([switch]$Phase07E, [switch]$BoardCorrection, [switch]$Phase07EFinal, [switch]$Phase08, [string]$Phase07EArtifactFolder = 'phase07e-android-artifacts')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$ludoSdk = Join-Path $env:LOCALAPPDATA 'Android/Sdk'
$ludoTools = Join-Path $ludoSdk 'build-tools/36.1.0'
$ludoJava = 'C:/Program Files/Java/jdk-21.0.10/bin/java.exe'
$ludoEvidence = if ($Phase08) { 'audit/phase-08/evidence/android/artifacts' } elseif ($Phase07EFinal) { 'audit/phase-07e-final/evidence/android/artifacts' } elseif ($BoardCorrection) { 'audit/board-correction/evidence/android/artifacts' } elseif ($Phase07E) { 'audit/phase-07e/evidence/android/artifacts' } else { 'audit/phase-07/qualification/evidence/android-artifacts' }
New-Item -ItemType Directory -Path $ludoEvidence -Force | Out-Null
$ludoRows = foreach ($ludoEdition in 'personal','commercial') {
  $ludoPackage = if ($ludoEdition -eq 'personal') { 'com.smvmsoftware.ludoarena' } else { 'com.smvmsoftware.ludoarena.commercial' }
  $ludoFolder = if ($Phase08 -or $Phase07E) { "dist/$Phase07EArtifactFolder/$ludoEdition" } else { "dist/phase07r-android-qualified-artifacts/$ludoEdition" }
  $ludoWebFolder = if ($Phase08) { "dist/phase08-final/$ludoEdition/browser" } elseif ($Phase07EFinal) { "dist/phase07ef-release/$ludoEdition/browser" } elseif ($BoardCorrection) { "dist/board-correction/$ludoEdition/browser" } elseif ($Phase07E) { "dist/phase07e/$ludoEdition/browser" } else { "dist/phase07r/$ludoEdition-web/browser" }
  $ludoWebCode = @(Get-ChildItem $ludoWebFolder -File | Where-Object Extension -In '.js','.css')
  $ludoSums = Get-Content -LiteralPath "$ludoFolder/SHA256SUMS.txt"
  foreach ($ludoFile in Get-ChildItem -LiteralPath $ludoFolder -File | Where-Object Extension -In '.apk','.aab') {
    $ludoHash = (Get-FileHash -LiteralPath $ludoFile.FullName).Hash.ToLowerInvariant()
    if ("$ludoHash  $($ludoFile.Name)" -notin $ludoSums) { throw 'Exported digest differs from checksum' }
    $ludoSigned = $ludoFile.Name -like '*-debug.apk'
    if ($ludoFile.Extension -eq '.apk') {
      $ludoBadging = & (Join-Path $ludoTools 'aapt2.exe') dump badging $ludoFile.FullName
      if ($LASTEXITCODE -ne 0 -or $ludoBadging[0] -notlike "package: name='$ludoPackage' versionCode='1' versionName='1.0.0-beta.1'*" -or
          "minSdkVersion:'26'" -notin $ludoBadging -or "targetSdkVersion:'36'" -notin $ludoBadging) {
        throw 'Invalid APK package or version'
      }
      $ludoBadging | Set-Content -Encoding UTF8 -LiteralPath "$ludoEvidence/$ludoEdition-$($ludoFile.BaseName)-badging.txt"
      $ludoSignatureLog = "$ludoEvidence/$ludoEdition-$($ludoFile.BaseName)-signature.txt"
      $ludoOldPreference = $ErrorActionPreference
      try {
        $ErrorActionPreference = 'Continue'
        & $ludoJava -jar (Join-Path $ludoTools 'lib/apksigner.jar') verify --verbose $ludoFile.FullName *> $ludoSignatureLog
        if (($LASTEXITCODE -eq 0) -ne $ludoSigned) { throw 'Incorrect APK signing state' }
      } finally { $ErrorActionPreference = $ludoOldPreference }
    }
    $ludoZip = [IO.Compression.ZipFile]::OpenRead($ludoFile.FullName)
    try {
      $ludoPrefix = 'assets/public/'
      if ($ludoFile.Extension -eq '.aab') {
        $ludoPrefix = 'base/assets/public/'
        $ludoManifest = $ludoZip.GetEntry('base/manifest/AndroidManifest.xml').Open()
        try {
          $ludoBuffer = New-Object IO.MemoryStream
          $ludoManifest.CopyTo($ludoBuffer)
          $ludoText = [Text.Encoding]::UTF8.GetString($ludoBuffer.ToArray())
        } finally { $ludoManifest.Dispose() }
        if (-not $ludoText.Contains(([char]$ludoPackage.Length).ToString() + $ludoPackage)) { throw 'Invalid AAB package ID' }
        if (@($ludoZip.Entries | Where-Object FullName -Match '^META-INF/.*\.(RSA|DSA|EC|SF)$').Count) {
          throw 'Expected unsigned AAB'
        }
      }
      foreach ($ludoWebFile in $ludoWebCode) {
        $ludoEntry = $ludoZip.GetEntry($ludoPrefix + $ludoWebFile.Name)
        if (-not $ludoEntry) { throw "Missing embedded file $($ludoWebFile.Name)" }
        $ludoData = $ludoEntry.Open()
        try {
          $ludoAssetHash = (Get-FileHash -InputStream $ludoData).Hash
        } finally { $ludoData.Dispose() }
        if ($ludoAssetHash -ne (Get-FileHash -LiteralPath $ludoWebFile.FullName).Hash) { throw 'Embedded asset differs from web build' }
      }
    } finally { $ludoZip.Dispose() }
    [pscustomobject]@{
      edition = $ludoEdition
      path = "$ludoFolder/$($ludoFile.Name)"
      applicationId = $ludoPackage
      versionName = '1.0.0-beta.1'
      versionCode = 1
      appMinSdk = 26
      appTargetSdk = 36
      sha256 = $ludoHash
      bytes = $ludoFile.Length
      signing = if ($ludoSigned) { 'DEBUG_SIGNED' } else { 'UNSIGNED' }
      bundledJsCssFilesMatched = $ludoWebCode.Count
    }
  }
}
@($ludoRows) | ConvertTo-Json | Set-Content -Encoding UTF8 -LiteralPath "$ludoEvidence/artifacts.json"
exit 0
