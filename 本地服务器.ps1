param([int]$Port = 8932, [string]$BindHost = '0.0.0.0')

$ErrorActionPreference = 'Stop'
$root = (Split-Path -Parent $MyInvocation.MyCommand.Path).TrimEnd('\')
$prefix = "http://127.0.0.1:$Port/"

$mime = @{
  '.html' = 'text/html; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.js'   = 'text/javascript; charset=utf-8'
  '.mjs'  = 'text/javascript; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.png'  = 'image/png'
  '.jpg'  = 'image/jpeg'
  '.jpeg' = 'image/jpeg'
  '.webp' = 'image/webp'
  '.gif'  = 'image/gif'
  '.svg'  = 'image/svg+xml'
  '.wasm' = 'application/wasm'
  '.task' = 'application/octet-stream'
  '.ico'  = 'image/x-icon'
  '.txt'  = 'text/plain; charset=utf-8'
}

try {
  $bindIp = if ($BindHost -eq '0.0.0.0' -or [string]::IsNullOrWhiteSpace($BindHost)) { [System.Net.IPAddress]::Any } else { [System.Net.IPAddress]::Parse($BindHost) }
  $listener = [System.Net.Sockets.TcpListener]::new($bindIp, $Port)
  $listener.Start()
} catch {
  Write-Host "端口 $Port 启动失败（可能被占用）：$($_.Exception.Message)" -ForegroundColor Yellow
  exit 1
}

Write-Host "本机访问：$prefix" -ForegroundColor Cyan
$lan = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object { $_.IPAddress -notmatch '^(127\.|169\.254\.)' -and $_.InterfaceAlias -notmatch 'vEthernet|Loopback|VMware|VirtualBox' } |
  Select-Object -First 1
if ($lan) { Write-Host "手机访问（同一 Wi-Fi）：http://$($lan.IPAddress):$Port/" -ForegroundColor Green }
Write-Host "关闭本窗口即可停止服务。" -ForegroundColor DarkGray

function Send-Response($stream, [int]$code, [string]$type, [byte[]]$body, [bool]$head) {
  $text = switch ($code) { 200 {'OK'} 403 {'Forbidden'} 404 {'Not Found'} default {'Error'} }
  $head_ = "HTTP/1.1 $code $text`r`nContent-Type: $type`r`nContent-Length: $($body.Length)`r`nCache-Control: no-store`r`nConnection: close`r`n`r`n"
  $hb = [System.Text.Encoding]::ASCII.GetBytes($head_)
  $stream.Write($hb, 0, $hb.Length)
  if (-not $head -and $body.Length -gt 0) { $stream.Write($body, 0, $body.Length) }
  $stream.Flush()
}

while ($true) {
  $client = $null
  try {
    $client = $listener.AcceptTcpClient()
    $client.ReceiveTimeout = 10000
    $stream = $client.GetStream()

    # 读取请求头
    $sb = New-Object System.Text.StringBuilder
    $buf = New-Object byte[] 8192
    while ($true) {
      $n = $stream.Read($buf, 0, $buf.Length)
      if ($n -le 0) { break }
      [void]$sb.Append([System.Text.Encoding]::ASCII.GetString($buf, 0, $n))
      if ($sb.ToString() -match "\r?\n\r?\n") { break }
    }
    $header = $sb.ToString()
    if ([string]::IsNullOrWhiteSpace($header)) { $client.Close(); continue }

    $requestLine = ($header -split "`r?`n")[0]
    $parts = $requestLine -split ' '
    $method = $parts[0]
    $rawPath = if ($parts.Length -gt 1) { $parts[1] } else { '/' }
    $isHead = ($method -eq 'HEAD')

    $pathOnly = ($rawPath -split '\?')[0]
    $rel = [System.Uri]::UnescapeDataString($pathOnly).TrimStart('/')
    if ([string]::IsNullOrWhiteSpace($rel)) { $rel = 'index.html' }
    $full = [System.IO.Path]::GetFullPath((Join-Path $root $rel))

    if (-not $full.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)) {
      Send-Response $stream 403 'text/plain; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes('403')) $isHead
    } elseif (Test-Path -LiteralPath $full -PathType Leaf) {
      $ext = [System.IO.Path]::GetExtension($full).ToLower()
      $type = if ($mime.ContainsKey($ext)) { $mime[$ext] } else { 'application/octet-stream' }
      $bytes = [System.IO.File]::ReadAllBytes($full)
      Send-Response $stream 200 $type $bytes $isHead
    } else {
      Send-Response $stream 404 'text/plain; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes('404 Not Found')) $isHead
    }
  } catch {
    # 单个连接异常不影响整体服务
  } finally {
    if ($client) { try { $client.Close() } catch {} }
  }
}