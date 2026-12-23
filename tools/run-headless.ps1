param(
  [string]$Hap = '',
  [string]$Page = 'pages/index/index',
  [string]$Inject = '',
  [string]$Tag = 'test',
  [int]$Port = 18961,
  [int]$Heap = 524288,
  [int]$DelayMs = 250,
  [int]$Count = 2,
  [string]$Shape = 'rect',
  [int]$W = 408,
  [int]$H = 480,
  [string]$Out = ''
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not $Hap) {
  $candidate = Get-ChildItem (Join-Path $root 'dist\unsigned') -Filter '*-unsigned-final.hap' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $candidate) { throw 'no unsigned HAP found in dist/unsigned' }
  $Hap = $candidate.FullName
}
if (-not (Test-Path -LiteralPath $Hap)) { throw "HAP not found: $Hap" }
if (-not $Out) { $Out = Join-Path $env:TEMP "news-$Tag.jpg" }
$stage = Join-Path $env:TEMP "news-stage-$Tag"
if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::ExtractToDirectory($Hap, $stage)
$appJs = Join-Path $stage 'assets\js\MainAbility\app.js'
if (-not (Test-Path -LiteralPath $appJs)) { throw "app.js not found: $appJs" }
if ($Inject) {
  if (-not (Test-Path -LiteralPath $Inject)) { throw "inject file not found: $Inject" }
  $prefix = [System.IO.File]::ReadAllText($Inject, [System.Text.Encoding]::UTF8)
  $appCode = [System.IO.File]::ReadAllText($appJs, [System.Text.Encoding]::UTF8)
  $utf8 = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($appJs, $prefix + "`n" + $appCode, $utf8)
}
$simDir = 'C:\Program Files\Huawei\DevEco Studio\sdk\default\hms\previewer\liteWearable\bin'
$simExe = Join-Path $simDir 'Simulator.exe'
$outLog = Join-Path $env:TEMP "news-$Tag-out.txt"
$errLog = Join-Path $env:TEMP "news-$Tag-err.txt"
$node = 'C:\Program Files\Huawei\DevEco Studio\tools\node\node.exe'
if (-not (Test-Path -LiteralPath $node)) { $node = 'node' }
$capJs = Join-Path $PSScriptRoot 'capture-frame.js'
$simArgs = @('-refresh','region','-projectID','283135113','-ts','trace_test_commandPipe','-j',(Join-Path $stage 'assets\js\MainAbility'),'-s',"liteharmony_news_$Tag",'-device','liteWearable','-shape',$Shape,'-sd','160','-bn','com.liteharmony.news','-or',"$W","$H",'-cr',"$W","$H",'-hs',"$Heap",'-n','entry','-url',$Page,'-ilt','false','-lws',"$Port")
if (Test-Path -LiteralPath $outLog) { Remove-Item -LiteralPath $outLog -Force }
if (Test-Path -LiteralPath $errLog) { Remove-Item -LiteralPath $errLog -Force }
$outDir = Split-Path -Parent $Out
if ($outDir -and -not (Test-Path -LiteralPath $outDir)) { New-Item -ItemType Directory -Force -Path $outDir | Out-Null }
if (Test-Path -LiteralPath $Out) { Remove-Item -LiteralPath $Out -Force }
$p = Start-Process -FilePath $simExe -ArgumentList $simArgs -WorkingDirectory $simDir -RedirectStandardOutput $outLog -RedirectStandardError $errLog -PassThru -WindowStyle Hidden
Start-Sleep -Milliseconds $DelayMs
$ok = $false
for ($i = 0; $i -lt 14; $i++) {
  $cap = & $node $capJs --port $Port --out $Out --timeout 6000 --count $Count 2>&1
  if ($LASTEXITCODE -eq 0 -and (Test-Path -LiteralPath $Out)) { $ok = $true; break }
  Start-Sleep -Milliseconds 250
}
Start-Sleep -Milliseconds 400
try { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } catch {}
Get-Process Simulator -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
if (-not $ok) {
  Write-Output "CAPTURE_FAIL tag=$Tag page=$Page"
  if (Test-Path -LiteralPath $outLog) { Get-Content -LiteralPath $outLog -Tail 30 }
  if (Test-Path -LiteralPath $errLog) { Get-Content -LiteralPath $errLog -Tail 30 }
  exit 1
}
$log = if (Test-Path -LiteralPath $outLog) { Get-Content -Raw -LiteralPath $outLog } else { '' }
$bad = @($log -split "`n" | Where-Object { $_ -match 'Eval JS file failed|Nothing to render|TypeError|ReferenceError|SyntaxError|JS_ERROR|JS Exception|JS HEAP OOM' })
Write-Output "OK tag=$Tag page=$Page out=$Out bytes=$((Get-Item -LiteralPath $Out).Length) errlines=$($bad.Count)"
if ($bad.Count -gt 0) { $bad | Select-Object -First 8 }