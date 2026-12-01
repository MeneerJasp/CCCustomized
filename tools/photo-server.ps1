# Converts a photo into a CCCustomized background with nobody touching the converter page: serves
# photo-to-background.html and the photo on this computer only (localhost), the page (opened in Claude's browser pane)
# converts the photo and sends the drawing back, and this writes it beside the photo and stops. Windows PowerShell 5.1
# or later. The first line printed is the address to open; at the end it prints where the drawing went and the
# photo's theme colour (a CCCustomized look seed). Exit 0 when saved. The page's drawing for phones goes beside it as
# "<name> phone.svg", where the look tool finds it.
#   powershell -NoProfile -ExecutionPolicy Bypass -File photo-server.ps1 -Photo "C:\Pictures\harbour.jpg" [-Out x.svg] [-Glyphs] [-Smooth]
# -Glyphs: the 1920 x 1040-window format (more detail). -Smooth: smooth stair-stepped outlines (an enlarged anime still).
param(
  [Parameter(Mandatory = $true)][string]$Photo,
  [string]$Out,
  [switch]$Glyphs,
  [switch]$Smooth,
  [int]$Minutes = 10
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
function Say([string]$line) { [Console]::Out.WriteLine($line); [Console]::Out.Flush() }

$Photo = (Resolve-Path -LiteralPath $Photo).ProviderPath
$types = @{ '.jpg' = 'image/jpeg'; '.jpeg' = 'image/jpeg'; '.png' = 'image/png'; '.webp' = 'image/webp'; '.gif' = 'image/gif'; '.bmp' = 'image/bmp'; '.avif' = 'image/avif' }
$type = $types[[IO.Path]::GetExtension($Photo).ToLowerInvariant()]
if (-not $type) { Say "Not a picture the browser can open (jpg, png, webp, gif, bmp or avif): $Photo"; exit 2 }
if (-not $Out) { $Out = Join-Path (Split-Path $Photo) ([IO.Path]::GetFileNameWithoutExtension($Photo) + ' background.svg') }
$Out = [IO.Path]::GetFullPath($Out)
$PhoneOut = [IO.Path]::ChangeExtension($Out, $null).TrimEnd('.') + ' phone.svg'
$page = [IO.File]::ReadAllBytes((Join-Path $PSScriptRoot 'photo-to-background.html'))
$picture = [IO.File]::ReadAllBytes($Photo)
# Every address carries a random token, so no other page on this computer can fetch the photo or send a drawing.
$token = [guid]::NewGuid().ToString('N')

$http = $null
foreach ($try in 1..20) {
  $port = Get-Random -Minimum 49200 -Maximum 65000
  $http = New-Object Net.HttpListener
  $http.Prefixes.Add("http://localhost:$port/")
  try { $http.Start(); break } catch { $http = $null }
}
if (-not $http) { Say 'Could not open a port on this computer.'; exit 3 }
$choices = $(if ($Glyphs) { '&way=glyphs' } else { '' }) + $(if ($Smooth) { '&smooth=1' } else { '' })
Say "http://localhost:$port/$token/?src=photo&save=save$choices"

function Reply($c, [int]$code, [byte[]]$bytes, [string]$kind) {
  $c.Response.StatusCode = $code
  $c.Response.Headers.Add('Cache-Control', 'no-store')
  if ($kind) { $c.Response.ContentType = $kind }
  if ($bytes) { $c.Response.ContentLength64 = $bytes.Length; $c.Response.OutputStream.Write($bytes, 0, $bytes.Length) }
  $c.Response.Close()
}
# The query as UTF-8 (HttpListener's own QueryString decodes with the system code page).
function Query($url) {
  $q = @{}
  foreach ($pair in $url.Query.TrimStart('?').Split('&')) {
    $kv = $pair.Split('=', 2)
    if ($kv.Length -eq 2) { $q[$kv[0]] = [Uri]::UnescapeDataString($kv[1].Replace('+', ' ')) }
  }
  $q
}

$deadline = (Get-Date).AddMinutes($Minutes)
while ($true) {
  $next = $http.GetContextAsync()
  while (-not $next.Wait(500)) {
    if ((Get-Date) -gt $deadline) { Say "Gave up after $Minutes minutes: the page never sent a drawing."; $http.Stop(); exit 4 }
  }
  $c = $next.Result
  $path = $c.Request.Url.AbsolutePath
  $method = $c.Request.HttpMethod
  if ($method -eq 'GET' -and $path -eq "/$token/") { Reply $c 200 $page 'text/html; charset=utf-8' }
  elseif ($method -eq 'GET' -and $path -eq "/$token/photo") { Reply $c 200 $picture $type }
  elseif ($method -eq 'POST' -and $path -eq "/$token/save") {
    $q = Query $c.Request.Url
    if ($q['error']) { Reply $c 200; Say "The page could not convert it: $($q['error'])"; $http.Stop(); exit 5 }
    $svg = (New-Object IO.StreamReader($c.Request.InputStream, [Text.Encoding]::UTF8)).ReadToEnd()
    if ($q['phone']) {
      if (-not ($svg.StartsWith('<svg') -and $svg.Contains('data-phone="1"'))) { Reply $c 400; continue }
      [IO.File]::WriteAllText($PhoneOut, $svg, (New-Object Text.UTF8Encoding $false))
      Reply $c 200
      Say "Phone drawing $PhoneOut"
      continue
    }
    if (-not ($svg.StartsWith('<svg') -and $svg.Contains('id="ccc-photo"'))) { Reply $c 400; continue }
    [IO.File]::WriteAllText($Out, $svg, (New-Object Text.UTF8Encoding $false))
    Reply $c 200
    Say "Saved $Out"
    Say "Theme colour $($q['seed'])"
    Say "Report: $($q['report'])"
    $http.Stop()
    exit 0
  }
  else { Reply $c 404 }
}
