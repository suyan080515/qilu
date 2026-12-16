param([string]$ProjectSdk = '', [string]$SigningDirectory = '')
$ErrorActionPreference = 'Stop'
$project = $PSScriptRoot
$workspace = Split-Path -Parent $project
$outputs = Join-Path $workspace 'outputs'
$tools = Join-Path $project '.build/sdk'
$buildTools = if ($ProjectSdk) { Join-Path $ProjectSdk 'build-tools/35.0.0' } else { Join-Path $tools 'build-tools-35.0.0/android-15' }
$platform = if ($ProjectSdk) { Join-Path $ProjectSdk 'platforms/android-35/android.jar' } else { Join-Path $tools 'platforms-android-35/android-35-ext15/android.jar' }
if (-not (Test-Path -LiteralPath $platform)) { throw 'Android 35 android.jar was not found.' }

function Step([string]$File,[string[]]$Arguments) {
    & $File @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$File failed with exit code $LASTEXITCODE" }
}
$work = Join-Path $env:TEMP ('deadline-apk-' + [Guid]::NewGuid().ToString('N'))
if ($work -match '[^\x00-\x7F]') { throw 'AAPT2 on Windows requires an ASCII-only temporary build path.' }
$gen = Join-Path $work 'gen'
$classes = Join-Path $work 'classes'
$dex = Join-Path $work 'dex'
$assets = Join-Path $work 'assets'
$local = Join-Path $assets 'app/local-assets'
foreach ($dir in @($gen,$classes,$dex,$local)) { [IO.Directory]::CreateDirectory($dir) | Out-Null }
$stagedPlatform = Join-Path $work 'android.jar'
Copy-Item -LiteralPath $platform -Destination $stagedPlatform
Copy-Item -LiteralPath (Join-Path $project 'res') -Destination $work -Recurse
Copy-Item -LiteralPath (Join-Path $project 'src') -Destination $work -Recurse
Copy-Item -LiteralPath (Join-Path $project 'test') -Destination $work -Recurse
Copy-Item -LiteralPath (Join-Path $project 'AndroidManifest.xml') -Destination $work
Copy-Item -LiteralPath (Join-Path $outputs '事项收件箱-交互原型.html') -Destination (Join-Path $assets 'app/index.html')
$inputAssets = Join-Path $outputs '事项收件箱-离线识别'
$assetNames = @('qilu-mark.png','campus-study.js','study-progress.js','campus-life.js','campus-life.css','jsqr.js','qrcode.js','LICENSE-jsqr.txt','LICENSE-qrcode-generator.txt','intake-parser.js','intake-files.js','assistant-skills.js','assistant-core.js','schedule.js','schedule.css','ledger.js','ledger.css','payment-import.js','academic.js','academic-capture.js','school-tools.js','ocr-data.js','tesseract.min.js','xlsx.full.min.js','suyan-avatar.png',
    'suyan-spritesheet.webp','third-party-notices.txt','LICENSE-tesseract-js.txt','LICENSE-tesseract-core.txt','LICENSE-tessdata.txt','LICENSE-sheetjs.txt')
$html = [IO.File]::ReadAllText((Join-Path $assets 'app/index.html'))
$main = [IO.File]::ReadAllText((Join-Path $work 'src/cn/suyan/inbox/MainActivity.java'))
$allowlist = [regex]::Match($main, '(?s)\bASSETS\s*=\s*new HashSet<>\(Arrays\.asList\((.*?)\)\);').Groups[1].Value
$assetReferences = @(
    [regex]::Matches($html, '(?is)<(?:script|link|img)\b[^>]*?\s(?:src|href)\s*=\s*["'']?事项收件箱-离线识别/([^"''\s>?#]+)') |
        ForEach-Object { [Uri]::UnescapeDataString($_.Groups[1].Value) } | Sort-Object -Unique
)
if ($assetReferences.Count -eq 0) { throw 'No WebView asset references were found.' }
foreach($name in $assetReferences) {
    if ($assetNames -cnotcontains $name -or -not $allowlist.Contains('"local-assets/' + $name + '"')) {
        throw "WebView asset is missing from a build list: $name"
    }
}
foreach($name in $assetNames) { Copy-Item -LiteralPath (Join-Path $inputAssets $name) -Destination $local }

$compiled = Join-Path $work 'resources.zip'
$unsigned = Join-Path $work 'unsigned.apk'
$aligned = Join-Path $work 'aligned.apk'
$apk = Join-Path $work 'deadline-inbox-test.apk'
Step (Join-Path $buildTools 'aapt2.exe') @('compile','--dir',(Join-Path $work 'res'),'-o',$compiled)
Step (Join-Path $buildTools 'aapt2.exe') @('link','-o',$unsigned,'-I',$stagedPlatform,'--manifest',(Join-Path $work 'AndroidManifest.xml'),'--java',$gen,$compiled)
$sources = @((Get-ChildItem -LiteralPath (Join-Path $work 'src'),$gen -Recurse -File -Filter '*.java').FullName)
$javaBin=if($env:JAVA_HOME){Join-Path $env:JAVA_HOME 'bin'}else{Split-Path -Parent (Get-Command javac.exe -ErrorAction Stop).Source}
$javac = Join-Path $javaBin 'javac.exe'
$javacArgs = @('-encoding','UTF-8','--release','8','-classpath',$stagedPlatform,'-d',$classes) + $sources
Step $javac $javacArgs
$archive = Join-Path $work 'classes.jar'
Step (Join-Path $javaBin 'jar.exe') @('cf',$archive,'-C',$classes,'.')
Step (Join-Path $buildTools 'd8.bat') @('--min-api','26','--lib',$stagedPlatform,'--output',$dex,$archive)

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$keystore = Join-Path $work 'test-signing.jks'
try {
    $zip = [IO.Compression.ZipFile]::Open($unsigned,[IO.Compression.ZipArchiveMode]::Update)
    try {
        foreach ($file in Get-ChildItem -LiteralPath $dex -File -Filter 'classes*.dex') {
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$file.FullName,$file.Name,[IO.Compression.CompressionLevel]::Optimal) | Out-Null
        }
        foreach ($file in Get-ChildItem -LiteralPath $assets -Recurse -File) {
            # Android AssetManager uses POSIX paths. AAPT2's Windows -A mode
            # emitted backslashes for this layout, which the device could not open.
            $relative = $file.FullName.Substring($assets.Length+1).Replace('\','/')
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$file.FullName,('assets/'+$relative),[IO.Compression.CompressionLevel]::Optimal) | Out-Null
        }
        if (-not $zip.GetEntry('assets/app/index.html')) { throw 'APK is missing its WebView entry.' }
    } finally { $zip.Dispose() }
    Step (Join-Path $buildTools 'zipalign.exe') @('-f','4',$unsigned,$aligned)
    if (!$SigningDirectory) { $SigningDirectory = Join-Path $project '.build' }
    $savedKey = Join-Path $SigningDirectory 'test-signing.jks'
    [IO.Directory]::CreateDirectory((Split-Path -Parent $savedKey)) | Out-Null
    if (Test-Path -LiteralPath $savedKey) { Copy-Item -LiteralPath $savedKey -Destination $keystore }
    if (-not (Test-Path -LiteralPath $keystore)) {
        Step (Join-Path $javaBin 'keytool.exe') @('-genkeypair','-noprompt','-keystore',$keystore,'-storepass','android','-keypass','android',
            '-alias','inbox-test','-dname','CN=Deadline Inbox Test','-keyalg','RSA','-keysize','2048','-validity','10000')
        Copy-Item -LiteralPath $keystore -Destination $savedKey
    }
    Step (Join-Path $buildTools 'apksigner.bat') @('sign','--ks',$keystore,'--ks-pass','pass:android','--key-pass','pass:android','--ks-key-alias','inbox-test','--out',$apk,$aligned)
    Step (Join-Path $buildTools 'apksigner.bat') @('verify','--verbose','--print-certs',$apk)
    Step (Join-Path $buildTools 'zipalign.exe') @('-c','4',$apk)
    $finalZip = [IO.Compression.ZipFile]::OpenRead($apk)
    try {
        foreach($name in $assetReferences) {
            if (-not $finalZip.GetEntry('assets/app/local-assets/' + $name)) {
                throw "Signed APK does not contain WebView asset: $name"
            }
        }
        Write-Host "WebView asset check PASS ($($assetReferences.Count) references)"
    } finally { $finalZip.Dispose() }
    $unitClasses = Join-Path $work 'tests'
    [IO.Directory]::CreateDirectory($unitClasses) | Out-Null
    $testSources = @((Get-ChildItem -LiteralPath (Join-Path $work 'test'),(Join-Path $project 'test-lib') -Recurse -File -Filter '*.java').FullName)
    $testCompilePath = "$classes;$stagedPlatform"
    Step $javac (@('-encoding','UTF-8','--release','8','-cp',$testCompilePath,'-d',$unitClasses) + $testSources)
    $testRunPath = "$unitClasses;$classes;$stagedPlatform"
    foreach ($test in Get-ChildItem -LiteralPath (Join-Path $work 'test') -File -Filter '*Test.java') {
        Step (Join-Path $javaBin 'java.exe') @("-Dqilu.project=$project",'-cp',$testRunPath,('cn.suyan.inbox.'+$test.BaseName))
    }
    foreach ($name in @('事项收件箱-Android测试版.apk','栖麓v1.0.2.apk')) {
        $delivery = Join-Path $outputs $name
        Copy-Item -LiteralPath $apk -Destination $delivery -Force
        Get-FileHash -LiteralPath $delivery -Algorithm SHA256
    }
} finally {
    if (Test-Path -LiteralPath $keystore -PathType Leaf) { Remove-Item -LiteralPath $keystore }
}
