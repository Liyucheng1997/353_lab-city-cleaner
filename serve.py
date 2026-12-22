"""《城市清理工》本地服务器：与 python -m http.server 相同，但要求浏览器每次校验缓存，更新后不会读到旧代码。"""
import http.server
import mimetypes
import sys

mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/css", ".css")


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8353
    print(f"城市清理工  ->  http://localhost:{port}   (Ctrl+C 退出)")
    http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
