param(
    [Parameter(Position = 0)]
    [int]$Port = 8000,
    [switch]$NoOpen
)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
$OutputEncoding = [System.Text.Encoding]::UTF8
try { $Host.UI.RawUI.WindowTitle = '电子礼簿系统 - 本地服务' } catch {}

$BindHost = '127.0.0.1'
$RootDir = $PSScriptRoot
Set-Location -LiteralPath $RootDir

if ($Port -lt 1 -or $Port -gt 65535) {
    Write-Host "[错误] 无效端口号: $Port（允许范围 1-65535）" -ForegroundColor Red
    exit 1
}

function Test-PortAvailable([string]$Addr, [int]$CandidatePort) {
    $probe = $null
    try {
        $probe = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Parse($Addr), $CandidatePort)
        $probe.Start()
        return $true
    } catch {
        return $false
    } finally {
        if ($null -ne $probe) {
            try { $probe.Stop() } catch {}
        }
    }
}

$RequestedPort = $Port
$MaxPort = [Math]::Min($Port + 20, 65535)
$SelectedPort = -1
for ($p = $Port; $p -le $MaxPort; $p++) {
    if (Test-PortAvailable $BindHost $p) {
        $SelectedPort = $p
        break
    }
}

if ($SelectedPort -lt 0) {
    Write-Host "[错误] 端口 $RequestedPort-$MaxPort 均已被占用，请指定其他端口，例如：start-windows.bat 8080" -ForegroundColor Red
    exit 1
}

$Url = "http://${BindHost}:${SelectedPort}/"

Write-Host '================================================' -ForegroundColor Cyan
Write-Host '  电子礼簿系统 - 本地 Web 服务' -ForegroundColor Cyan
Write-Host '================================================' -ForegroundColor Cyan
if ($SelectedPort -ne $RequestedPort) {
    Write-Host "[提示] 端口 $RequestedPort 已被占用，已自动改用端口 $SelectedPort。" -ForegroundColor Yellow
    Write-Host '       注意：浏览器本地数据按端口隔离，如已有旧数据请关闭占用原端口的程序后重启。' -ForegroundColor Yellow
}
Write-Host "访问地址: $Url" -ForegroundColor Green
Write-Host '使用期间请勿关闭此窗口；按 Ctrl+C 可停止服务。'
Write-Host ''

function Start-BrowserWhenReady([string]$Addr, [int]$TargetPort, [string]$TargetUrl) {
    Start-Job -ScriptBlock {
        param($h, $p, $u)
        for ($i = 0; $i -lt 50; $i++) {
            Start-Sleep -Milliseconds 150
            $client = $null
            try {
                $client = New-Object System.Net.Sockets.TcpClient
                $client.Connect($h, $p)
                $client.Close()
                Start-Process $u
                return
            } catch {
                if ($null -ne $client) { try { $client.Dispose() } catch {} }
            }
        }
    } -ArgumentList $Addr, $TargetPort, $TargetUrl | Out-Null
}

function Find-Python3 {
    $candidates = @(
        @{ Exe = 'py'; Prefix = @('-3') },
        @{ Exe = 'python'; Prefix = @() },
        @{ Exe = 'python3'; Prefix = @() }
    )
    foreach ($item in $candidates) {
        $cmd = Get-Command $item.Exe -ErrorAction SilentlyContinue
        if ($null -eq $cmd) { continue }
        try {
            $checkArgs = @($item.Prefix) + @('-c', 'import sys; raise SystemExit(0 if sys.version_info >= (3, 7) else 1)')
            & $cmd.Source @checkArgs *> $null
            if ($LASTEXITCODE -eq 0) {
                return @{ Source = $cmd.Source; Prefix = $item.Prefix }
            }
        } catch {}
    }
    return $null
}

function Start-PowerShellStaticServer([string]$Addr, [int]$TargetPort, [string]$Root) {
    $mimeMap = @{
        '.html'  = 'text/html; charset=utf-8'
        '.htm'   = 'text/html; charset=utf-8'
        '.js'    = 'text/javascript; charset=utf-8'
        '.mjs'   = 'text/javascript; charset=utf-8'
        '.css'   = 'text/css; charset=utf-8'
        '.json'  = 'application/json; charset=utf-8'
        '.svg'   = 'image/svg+xml'
        '.png'   = 'image/png'
        '.jpg'   = 'image/jpeg'
        '.jpeg'  = 'image/jpeg'
        '.gif'   = 'image/gif'
        '.webp'  = 'image/webp'
        '.ico'   = 'image/x-icon'
        '.woff'  = 'font/woff'
        '.woff2' = 'font/woff2'
        '.ttf'   = 'font/ttf'
        '.otf'   = 'font/otf'
        '.txt'   = 'text/plain; charset=utf-8'
    }

    $rootFull = [System.IO.Path]::GetFullPath($Root).TrimEnd('\')
    $rootPrefix = $rootFull + '\'
    $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Parse($Addr), $TargetPort)
    $listener.Start()

    try {
        while ($true) {
            if (-not $listener.Pending()) {
                Start-Sleep -Milliseconds 25
                continue
            }
            $client = $null
            try {
                $client = $listener.AcceptTcpClient()
                $client.ReceiveTimeout = 2000
                $client.SendTimeout = 10000
                $stream = $client.GetStream()
                $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII, $false, 4096, $true)
                $requestLine = $reader.ReadLine()
                if ([string]::IsNullOrWhiteSpace($requestLine)) { continue }
                while ($true) {
                    $headerLine = $reader.ReadLine()
                    if ([string]::IsNullOrEmpty($headerLine)) { break }
                }

                $parts = $requestLine.Split(' ')
                if ($parts.Length -lt 2) { continue }
                $method = $parts[0].ToUpperInvariant()
                $rawTarget = $parts[1]

                if ($method -ne 'GET' -and $method -ne 'HEAD') {
                    $resp = [System.Text.Encoding]::ASCII.GetBytes("HTTP/1.1 405 Method Not Allowed`r`nContent-Length: 0`r`nConnection: close`r`n`r`n")
                    $stream.Write($resp, 0, $resp.Length)
                    continue
                }

                $cleanPath = ($rawTarget -split '[?#]', 2)[0]
                $decodedPath = [System.Uri]::UnescapeDataString($cleanPath)
                $relPath = $decodedPath.Replace('\', '/').TrimStart('/').Replace('/', '\')
                if ([string]::IsNullOrEmpty($relPath)) { $relPath = 'index.html' }

                $fullPath = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($rootFull, $relPath))
                $insideRoot = $fullPath.Equals($rootFull, [System.StringComparison]::OrdinalIgnoreCase) -or
                              $fullPath.StartsWith($rootPrefix, [System.StringComparison]::OrdinalIgnoreCase)

                if (-not $insideRoot) {
                    $resp = [System.Text.Encoding]::ASCII.GetBytes("HTTP/1.1 403 Forbidden`r`nContent-Length: 0`r`nConnection: close`r`n`r`n")
                    $stream.Write($resp, 0, $resp.Length)
                    continue
                }

                if ([System.IO.Directory]::Exists($fullPath)) {
                    $fullPath = [System.IO.Path]::Combine($fullPath, 'index.html')
                }

                if (-not [System.IO.File]::Exists($fullPath)) {
                    $body = [System.Text.Encoding]::UTF8.GetBytes('404 Not Found')
                    $hdr = [System.Text.Encoding]::ASCII.GetBytes("HTTP/1.1 404 Not Found`r`nContent-Type: text/plain; charset=utf-8`r`nContent-Length: $($body.Length)`r`nConnection: close`r`n`r`n")
                    $stream.Write($hdr, 0, $hdr.Length)
                    if ($method -ne 'HEAD') { $stream.Write($body, 0, $body.Length) }
                    continue
                }

                $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
                $contentType = if ($mimeMap.ContainsKey($ext)) { $mimeMap[$ext] } else { 'application/octet-stream' }
                $fileInfo = New-Object System.IO.FileInfo($fullPath)
                $hdr = [System.Text.Encoding]::ASCII.GetBytes("HTTP/1.1 200 OK`r`nContent-Type: $contentType`r`nContent-Length: $($fileInfo.Length)`r`nCache-Control: no-cache`r`nConnection: close`r`n`r`n")
                $stream.Write($hdr, 0, $hdr.Length)
                if ($method -ne 'HEAD') {
                    $fs = [System.IO.File]::OpenRead($fullPath)
                    try { $fs.CopyTo($stream) } finally { $fs.Dispose() }
                }
            } catch {
                # 忽略浏览器预连接空闲超时或主动断开
            } finally {
                if ($null -ne $client) { try { $client.Close() } catch {} }
            }
        }
    } finally {
        $listener.Stop()
    }
}

$py = Find-Python3
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue

if (-not $NoOpen) {
    Start-BrowserWhenReady $BindHost $SelectedPort $Url
}

if ($null -ne $py) {
    Write-Host "[引擎] Python 3 ($($py.Source))" -ForegroundColor DarkGray
    # 仅使用单引号避免 PowerShell 5.1 传递双引号给外部进程时被吞掉；强制修正 .js MIME 防止受 Windows 注册表影响
    $pyCode = @'
import http.server, sys
port = int(sys.argv[1])
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.js': 'text/javascript; charset=utf-8',
        '.mjs': 'text/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.json': 'application/json; charset=utf-8',
        '.svg': 'image/svg+xml',
        '.webp': 'image/webp',
        '.woff': 'font/woff',
        '.woff2': 'font/woff2',
        '.ttf': 'font/ttf',
    }
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()
class S(http.server.ThreadingHTTPServer):
    allow_reuse_address = True
try:
    S(('127.0.0.1', port), H).serve_forever()
except KeyboardInterrupt:
    pass
'@
    $pyArgs = @($py.Prefix) + @('-c', $pyCode, [string]$SelectedPort)
    & $py.Source @pyArgs
} elseif ($null -ne $nodeCmd) {
    Write-Host "[引擎] Node.js ($($nodeCmd.Source))" -ForegroundColor DarkGray
    $nodeCode = @'
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve('.'), port = Number(process.argv[1]);
const mime = { '.html':'text/html; charset=utf-8', '.htm':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.mjs':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.json':'application/json; charset=utf-8', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.gif':'image/gif', '.webp':'image/webp', '.ico':'image/x-icon', '.woff':'font/woff', '.woff2':'font/woff2', '.ttf':'font/ttf', '.otf':'font/otf', '.txt':'text/plain; charset=utf-8' };
const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  let urlPath; try { urlPath = decodeURIComponent((req.url || '/').split('?')[0]); } catch { res.writeHead(400); return res.end(); }
  let filePath = path.resolve(root, '.' + urlPath);
  if (filePath !== root && !filePath.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
  fs.stat(filePath, (err, st) => {
    if (!err && st.isDirectory()) filePath = path.join(filePath, 'index.html');
    fs.stat(filePath, (err2, st2) => {
      if (err2 || !st2.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('404 Not Found'); }
      res.writeHead(200, { 'Content-Type': mime[path.extname(filePath).toLowerCase()] || 'application/octet-stream', 'Content-Length': st2.size, 'Cache-Control': 'no-cache' });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(filePath).pipe(res);
    });
  });
});
server.listen(port, '127.0.0.1');
process.on('SIGINT', () => { server.close(() => process.exit(0)); });
'@
    & $nodeCmd.Source -e $nodeCode ([string]$SelectedPort)
} else {
    Write-Host '[引擎] Windows 内置 PowerShell 静态服务（零依赖模式）' -ForegroundColor DarkGray
    Start-PowerShellStaticServer $BindHost $SelectedPort $RootDir
}
