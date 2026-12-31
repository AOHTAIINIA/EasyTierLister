param([string]$SdkSource = '')

$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$root = Split-Path $here -Parent
$appDir = Join-Path $root 'app'
$sdk = Join-Path $here 'sdk'
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$fw = Split-Path $csc -Parent
if ($env:ETL_CSC) { $csc = $env:ETL_CSC }

New-Item -ItemType Directory -Force $sdk | Out-Null

function Copy-Sdk($pkg) {
  foreach ($f in 'lib\net462\Microsoft.Web.WebView2.Core.dll', 'lib\net462\Microsoft.Web.WebView2.WinForms.dll', 'runtimes\win-x64\native\WebView2Loader.dll') {
    Copy-Item (Join-Path $pkg $f) $sdk -Force
  }
}
if ($SdkSource) { Copy-Sdk $SdkSource }
$need = 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll'
if (@($need | Where-Object { -not (Test-Path (Join-Path $sdk $_)) }).Count) {

  $ver = '1.0.4314.35'
  $tmp = Join-Path ([IO.Path]::GetTempPath()) "webview2-$ver"
  $zip = "$tmp.zip"
  Write-Host "Downloading WebView2 SDK $ver from nuget.org..."
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  Invoke-WebRequest "https://www.nuget.org/api/v2/package/Microsoft.Web.WebView2/$ver" -OutFile $zip -UseBasicParsing

  if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne '90778DEB1B77E36292828B4B5833C9255C27533F40E0DDD55891AE718944EDC4') { Remove-Item $zip -Force; throw 'WebView2 package hash mismatch, build stopped' }
  if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [IO.Compression.ZipFile]::ExtractToDirectory($zip, $tmp)
  Copy-Sdk $tmp
  Remove-Item $tmp, $zip -Recurse -Force
}

$ico = Join-Path $here 'icon.ico'
$previewPng = Join-Path $here 'icon-256.png'
if (-not (Test-Path $ico)) {
  Add-Type -AssemblyName System.Drawing
  function New-RoundRect([single]$x, [single]$y, [single]$w, [single]$h, [single]$r) {
    $p = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $r * 2
    $p.AddArc($x, $y, $d, $d, 180, 90); $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
    $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90); $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
    $p.CloseFigure(); return $p
  }
  function New-Pen([System.Drawing.Color]$c, [single]$w) {
    $pen = New-Object System.Drawing.Pen $c, $w
    $pen.StartCap = 'Round'; $pen.EndCap = 'Round'
    return $pen
  }
  $ink = [System.Drawing.Color]::FromArgb(244, 244, 245)
  $track = [System.Drawing.Color]::FromArgb(46, 244, 244, 245)
  $rows = @(@(21, 47), @(32, 38), @(43, 27))
  $pngs = @()
  foreach ($s in 256, 128, 64, 48, 32, 24, 16) {
    $bmp = New-Object System.Drawing.Bitmap $s, $s
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'AntiAlias'; $g.PixelOffsetMode = 'HighQuality'
    $g.Clear([System.Drawing.Color]::Transparent)
    $k = $s / 64.0

    $tilePath = New-RoundRect 0 0 ($s - 1) ($s - 1) (18 * $k)
    $g.FillPath((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(17, 17, 19))), $tilePath)
    $sw = 6.5 * $k; if ($s -le 24) { $sw = [Math]::Max($sw, 2.2) }
    if ($s -ge 32) {
      $tp = New-Pen $track $sw
      foreach ($r in $rows) { $g.DrawLine($tp, [single](17 * $k), [single]($r[0] * $k), [single](47 * $k), [single]($r[0] * $k)) }
    }
    $ip = New-Pen $ink $sw
    foreach ($r in $rows) { $g.DrawLine($ip, [single](17 * $k), [single]($r[0] * $k), [single]($r[1] * $k), [single]($r[0] * $k)) }
    $g.Dispose()
    if ($s -eq 256) { $bmp.Save($previewPng, [System.Drawing.Imaging.ImageFormat]::Png) }
    $ms = New-Object System.IO.MemoryStream
    $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
    $pngs += , @($s, $ms.ToArray())
  }
  $out = New-Object System.IO.MemoryStream
  $w = New-Object System.IO.BinaryWriter $out
  $w.Write([UInt16]0); $w.Write([UInt16]1); $w.Write([UInt16]$pngs.Count)
  $offset = 6 + 16 * $pngs.Count
  foreach ($p in $pngs) {
    $sz = $p[0]; $data = $p[1]
    $w.Write([byte]($(if ($sz -ge 256) { 0 } else { $sz }))); $w.Write([byte]($(if ($sz -ge 256) { 0 } else { $sz })))
    $w.Write([byte]0); $w.Write([byte]0); $w.Write([UInt16]1); $w.Write([UInt16]32)
    $w.Write([UInt32]$data.Length); $w.Write([UInt32]$offset); $offset += $data.Length
  }
  foreach ($p in $pngs) { $w.Write($p[1]) }
  [IO.File]::WriteAllBytes($ico, $out.ToArray())
}

$rsp = New-Object System.Collections.Generic.List[string]
$assets = @(Get-ChildItem (Join-Path $appDir 'css'), (Join-Path $appDir 'js') -Recurse -File)
foreach ($f in $assets) {
  $rel = $f.FullName.Substring($appDir.Length + 1).Replace('\', '/')
  $rsp.Add("/resource:`"$($f.FullName)`",web/$rel")
}

$sha = [System.Security.Cryptography.SHA256]::Create()
$all = New-Object System.IO.MemoryStream
foreach ($f in $assets) { $b = [IO.File]::ReadAllBytes($f.FullName); $all.Write($b, 0, $b.Length) }
$ver = ([BitConverter]::ToString($sha.ComputeHash($all.ToArray())) -replace '-', '').Substring(0, 10).ToLower()
$objDir = Join-Path $here 'obj'
New-Item -ItemType Directory -Force $objDir | Out-Null
$html = [IO.File]::ReadAllText((Join-Path $appDir 'index.html'), [Text.Encoding]::UTF8)
$html = [regex]::Replace($html, '((?:src|href)="(?:css|js)/[^"?]+)"', ('$1?v=' + $ver + '"'))
$stamped = Join-Path $objDir 'index.html'
[IO.File]::WriteAllText($stamped, $html, (New-Object System.Text.UTF8Encoding $false))
$rsp.Add("/resource:`"$stamped`",web/index.html")
Write-Host "UI version: $ver"

if ([IO.File]::ReadAllText((Join-Path $appDir 'js\app.js'), [Text.Encoding]::UTF8) -notmatch "APP_VERSION = '([\d.]+)'") { throw 'APP_VERSION not found in app.js' }
$appVer = $Matches[1]
$info = Join-Path $objDir 'AssemblyInfo.cs'
[IO.File]::WriteAllLines($info, @('using System.Reflection;', '[assembly: AssemblyTitle("EasyTierLister")]', '[assembly: AssemblyProduct("EasyTierLister")]',
  "[assembly: AssemblyFileVersion(`"$appVer.0.0`")]", "[assembly: AssemblyInformationalVersion(`"$appVer`")]"), (New-Object System.Text.UTF8Encoding $false))
$rsp.Add("/resource:`"$(Join-Path $sdk 'Microsoft.Web.WebView2.Core.dll')`",lib/Microsoft.Web.WebView2.Core.dll")
$rsp.Add("/resource:`"$(Join-Path $sdk 'Microsoft.Web.WebView2.WinForms.dll')`",lib/Microsoft.Web.WebView2.WinForms.dll")
$rsp.Add("/resource:`"$(Join-Path $sdk 'WebView2Loader.dll')`",native/WebView2Loader.dll")
$rsp.Add("/r:`"$(Join-Path $sdk 'Microsoft.Web.WebView2.Core.dll')`"")
$rsp.Add("/r:`"$(Join-Path $sdk 'Microsoft.Web.WebView2.WinForms.dll')`"")

foreach ($lib in 'mscorlib', 'System', 'System.Core', 'System.Drawing', 'System.Windows.Forms', 'System.Web.Extensions', 'System.Security') {
  $rsp.Add("/r:`"$(Join-Path $fw "$lib.dll")`"")
}

$gcfg = Join-Path $here 'google-client.json'
if (Test-Path $gcfg) { $rsp.Add("/resource:`"$gcfg`",config/google-client.json"); Write-Host 'Google key: embedded in the exe' -ForegroundColor Cyan }
$rsp.Add("/win32icon:`"$ico`"")
$rsp.Add("/win32manifest:`"$(Join-Path $here 'app.manifest')`"")
$tmpOut = Join-Path $here 'TierList.build.exe'
$rsp.Add("/out:`"$tmpOut`"")
$rsp.Add("`"$(Join-Path $here 'Program.cs')`"")
$rsp.Add("`"$info`"")
$rspFile = Join-Path $here 'build.rsp'
[IO.File]::WriteAllLines($rspFile, $rsp, (New-Object System.Text.UTF8Encoding $false))

& $csc /noconfig /nostdlib+ /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 "@$rspFile"
if ($LASTEXITCODE -ne 0) { throw "Compilation failed ($LASTEXITCODE)" }
Remove-Item $rspFile -Force

$final = Join-Path $root 'EasyTierLister.exe'
for ($i = 0; $i -lt 10; $i++) {
  try { Copy-Item $tmpOut $final -Force -ErrorAction Stop; break }
  catch { if ($i -eq 9) { throw "Could not replace $final, close the app and build again" }; Start-Sleep -Milliseconds 700 }
}
Remove-Item $tmpOut -Force
$size = [math]::Round((Get-Item $final).Length / 1MB, 2)
Write-Host "Done: $final ($size MB)" -ForegroundColor Green

