param(
    [ValidateSet('personal','commercial')][string]$Edition,
    [ValidateSet('dist/phase-10B','dist/phase-10B-staged','dist/phase-10C')][string]$ArtifactRoot = 'dist/phase-10B'
)

$ErrorActionPreference = 'Stop'
$env:JAVA_HOME = if ($env:JAVA_HOME) { $env:JAVA_HOME } else { 'C:\Program Files\Java\jdk-21.0.10' }
$env:ANDROID_HOME = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { "$env:LOCALAPPDATA/Android/Sdk" }
$artifact = $ArtifactRoot
$web = "$artifact/web/$Edition"
$pwa = "$artifact/pwa/$Edition"
$qa = "$artifact/$Edition"
New-Item -ItemType Directory -Force $web,$pwa,$qa,"$artifact/android" | Out-Null

node node_modules/@angular/cli/bin/ng.js build --configuration "production,$Edition"
if ($LASTEXITCODE) { exit $LASTEXITCODE }
Copy-Item -Recurse -Force dist/ludo-arena/browser $web
Copy-Item -Recurse -Force "$web/browser" $pwa
node node_modules/@capacitor/cli/bin/capacitor sync android
if ($LASTEXITCODE) { exit $LASTEXITCODE }

$gradle = @('-p', 'android', '--offline', ':app:assembleDebug')
if ($Edition -eq 'commercial') { $gradle += '-PludoCommercialEdition=true' }
$ErrorActionPreference = 'Continue'
& android/gradlew.bat @gradle
if ($LASTEXITCODE) { exit $LASTEXITCODE }
$ErrorActionPreference = 'Stop'
$title = (Get-Culture).TextInfo.ToTitleCase($Edition)
$apk = "$artifact/android/Ludo-Arena-$title-Refined.apk"
Copy-Item -Force android/app/build/outputs/apk/debug/app-debug.apk $apk
Copy-Item -Force $apk "$qa/LudoArena-1.0.0-beta.1-debug.apk"
