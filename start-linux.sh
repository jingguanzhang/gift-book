#!/usr/bin/env bash
set -euo pipefail

BIND_HOST="127.0.0.1"
PORT="8000"
NO_OPEN="0"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --no-open)
      NO_OPEN="1"
      shift
      ;;
    -h|--help)
      echo "用法: $0 [端口号，默认 8000] [--no-open]"
      exit 0
      ;;
    *)
      PORT="$1"
      shift
      ;;
  esac
done

if ! [[ "$PORT" =~ ^[0-9]+$ ]] || (( PORT < 1 || PORT > 65535 )); then
  echo "[错误] 无效端口号: $PORT（允许范围 1-65535）" >&2
  exit 1
fi

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

find_python3() {
  local cand
  for cand in python3 python; do
    if command -v "$cand" >/dev/null 2>&1; then
      if "$cand" -c 'import sys; raise SystemExit(0 if sys.version_info >= (3, 7) else 1)' >/dev/null 2>&1; then
        printf '%s' "$cand"
        return 0
      fi
    fi
  done
  return 1
}

PYTHON_BIN="$(find_python3 || true)"
NODE_BIN="$(command -v node || true)"
PHP_BIN="$(command -v php || true)"

is_port_listening() {
  local p="$1"
  if [[ -n "$PYTHON_BIN" ]]; then
    "$PYTHON_BIN" -c 'import socket, sys; s = socket.socket(); s.settimeout(0.2); rc = s.connect_ex(("127.0.0.1", int(sys.argv[1]))); s.close(); raise SystemExit(0 if rc == 0 else 1)' "$p" 2>/dev/null
    return $?
  fi
  if command -v lsof >/dev/null 2>&1; then
    lsof -iTCP:"$p" -sTCP:LISTEN -Pn >/dev/null 2>&1
    return $?
  fi
  if command -v ss >/dev/null 2>&1; then
    ss -ltn "sport = :$p" 2>/dev/null | tail -n +2 | grep -q .
    return $?
  fi
  if command -v nc >/dev/null 2>&1; then
    nc -z 127.0.0.1 "$p" >/dev/null 2>&1
    return $?
  fi
  (exec 3<>"/dev/tcp/127.0.0.1/$p") >/dev/null 2>&1
}

is_port_available() {
  local p="$1"
  if [[ -n "$PYTHON_BIN" ]]; then
    "$PYTHON_BIN" -c 'import socket, sys
s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
try:
    s.bind(("127.0.0.1", int(sys.argv[1])))
except OSError:
    raise SystemExit(1)
finally:
    s.close()' "$p" 2>/dev/null
    return $?
  fi
  ! is_port_listening "$p"
}

REQUESTED_PORT="$PORT"
MAX_PORT=$(( PORT + 20 ))
if (( MAX_PORT > 65535 )); then MAX_PORT=65535; fi

SELECTED_PORT=""
for (( p = PORT; p <= MAX_PORT; p++ )); do
  if is_port_available "$p"; then
    SELECTED_PORT="$p"
    break
  fi
done

if [[ -z "$SELECTED_PORT" ]]; then
  echo "[错误] 端口 ${REQUESTED_PORT}-${MAX_PORT} 均已被占用，请指定其他端口，例如：$0 8080" >&2
  exit 1
fi

URL="http://${BIND_HOST}:${SELECTED_PORT}/"

open_browser() {
  local target="$1"
  local os_name
  os_name="$(uname -s 2>/dev/null || echo unknown)"
  if [[ "$os_name" == "Darwin" ]]; then
    open "$target" >/dev/null 2>&1 &
    return 0
  fi
  if [[ -n "${WSL_DISTRO_NAME:-}" ]] || grep -qi microsoft /proc/version 2>/dev/null; then
    if command -v wslview >/dev/null 2>&1; then
      wslview "$target" >/dev/null 2>&1 &
      return 0
    elif command -v cmd.exe >/dev/null 2>&1; then
      cmd.exe /c start "" "$target" >/dev/null 2>&1 &
      return 0
    fi
  fi
  local opener
  for opener in xdg-open sensible-browser x-www-browser; do
    if command -v "$opener" >/dev/null 2>&1; then
      "$opener" "$target" >/dev/null 2>&1 &
      return 0
    fi
  done
  if command -v gio >/dev/null 2>&1; then
    gio open "$target" >/dev/null 2>&1 &
    return 0
  fi
  echo "[提示] 未检测到可用的浏览器启动命令，请手动在浏览器打开: $target"
}

echo "================================================"
echo "  电子礼簿系统 - 本地 Web 服务"
echo "================================================"
if [[ "$SELECTED_PORT" != "$REQUESTED_PORT" ]]; then
  echo "[提示] 端口 ${REQUESTED_PORT} 已被占用，已自动改用端口 ${SELECTED_PORT}。"
  echo "       注意：浏览器本地数据按端口隔离，如已有旧数据请关闭占用原端口的程序后重启。"
fi
echo "访问地址: $URL"
echo "使用期间请勿关闭此终端；按 Ctrl+C 可停止服务。"
echo ""

if [[ -z "$PYTHON_BIN" && -z "$NODE_BIN" && -z "$PHP_BIN" ]]; then
  echo "[错误] 未找到可用的本地服务器运行时（需要 Python 3、Node.js 或 PHP 之一）。" >&2
  echo "       请安装 Python 3（https://www.python.org）或 Node.js（https://nodejs.org）后重试。" >&2
  exit 1
fi

if [[ "$NO_OPEN" == "0" ]]; then
  (
    for _ in $(seq 1 50); do
      sleep 0.15
      if is_port_listening "$SELECTED_PORT"; then
        open_browser "$URL"
        exit 0
      fi
    done
  ) &
fi

if [[ -n "$PYTHON_BIN" ]]; then
  echo "[引擎] Python 3 ($(command -v "$PYTHON_BIN"))"
  exec "$PYTHON_BIN" -c '
import http.server, sys
port = int(sys.argv[1])
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript; charset=utf-8",
        ".mjs": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".svg": "image/svg+xml",
        ".webp": "image/webp",
        ".woff": "font/woff",
        ".woff2": "font/woff2",
        ".ttf": "font/ttf",
    }
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()
class S(http.server.ThreadingHTTPServer):
    allow_reuse_address = True
try:
    S(("127.0.0.1", port), H).serve_forever()
except KeyboardInterrupt:
    pass
' "$SELECTED_PORT"
elif [[ -n "$NODE_BIN" ]]; then
  echo "[引擎] Node.js ($NODE_BIN)"
  exec "$NODE_BIN" -e '
const http = require("http"), fs = require("fs"), path = require("path");
const root = path.resolve("."), port = Number(process.argv[1]);
const mime = { ".html":"text/html; charset=utf-8", ".htm":"text/html; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".mjs":"text/javascript; charset=utf-8", ".css":"text/css; charset=utf-8", ".json":"application/json; charset=utf-8", ".svg":"image/svg+xml", ".png":"image/png", ".jpg":"image/jpeg", ".jpeg":"image/jpeg", ".gif":"image/gif", ".webp":"image/webp", ".ico":"image/x-icon", ".woff":"font/woff", ".woff2":"font/woff2", ".ttf":"font/ttf", ".otf":"font/otf", ".txt":"text/plain; charset=utf-8" };
const server = http.createServer((req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); return res.end(); }
  let urlPath; try { urlPath = decodeURIComponent((req.url || "/").split("?")[0]); } catch { res.writeHead(400); return res.end(); }
  let filePath = path.resolve(root, "." + urlPath);
  if (filePath !== root && !filePath.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
  fs.stat(filePath, (err, st) => {
    if (!err && st.isDirectory()) filePath = path.join(filePath, "index.html");
    fs.stat(filePath, (err2, st2) => {
      if (err2 || !st2.isFile()) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); return res.end("404 Not Found"); }
      res.writeHead(200, { "Content-Type": mime[path.extname(filePath).toLowerCase()] || "application/octet-stream", "Content-Length": st2.size, "Cache-Control": "no-cache" });
      if (req.method === "HEAD") return res.end();
      fs.createReadStream(filePath).pipe(res);
    });
  });
});
server.listen(port, "127.0.0.1");
process.on("SIGINT", () => server.close(() => process.exit(0)));
' "$SELECTED_PORT"
else
  echo "[引擎] PHP ($PHP_BIN)"
  exec "$PHP_BIN" -S "${BIND_HOST}:${SELECTED_PORT}" -t "$ROOT_DIR"
fi
