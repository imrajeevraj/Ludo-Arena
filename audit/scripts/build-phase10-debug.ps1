param([ValidateSet('personal','commercial')][string]$Edition)
$ErrorActionPreference = 'Stop'
$binary = (Get-Command node.exe).Source
$ng = 'node_modules/@angular/cli/bin/ng.js'
$env:JAVA_HOME = if ($env:JAVA_HOME) { $env:JAVA_HOME } else { 'C:\Program Files\Java\jdk-21.0.10' }
$env:ANDROID_HOME = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { "$env:LOCALAPPDATA/Android/Sdk" }
& $binary $ng build --configuration "production,$Edition"
if ($LASTEXITCODE) { exit $LASTEXITCODE }
$webRoot = "dist/web/$Edition"
New-Item -ItemType Directory -Force $webRoot | Out-Null
Copy-Item -Recurse -Force dist/ludo-arena/browser $webRoot
& $binary node_modules/@capacitor/cli/bin/capacitor sync android
if ($LASTEXITCODE) { exit $LASTEXITCODE }
$gradleArgs = @('-p','android','--offline',':app:assembleDebug')
if ($Edition -eq 'commercial') { $gradleArgs += '-PludoCommercialEdition=true' }
$ErrorActionPreference = 'Continue'
& android/gradlew.bat @gradleArgs
if ($LASTEXITCODE) { exit $LASTEXITCODE }
$ErrorActionPreference = 'Stop'
$title = (Get-Culture).TextInfo.ToTitleCase($Edition)
$apk = "dist/android/Ludo-Arena-$title-UI-Refined.apk"
Copy-Item -Force android/app/build/outputs/apk/debug/app-debug.apk $apk
$testPath = "dist/phase10-native/$Edition"
New-Item -ItemType Directory -Force $testPath | Out-Null
Copy-Item -Force $apk "$testPath/LudoArena-1.0.0-beta.1-debug.apk"
