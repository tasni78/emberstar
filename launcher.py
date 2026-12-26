#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""星烬猎手 EMBERSTAR 本地启动器（Windows / macOS / Linux 通用）

在 127.0.0.1 的随机空闲端口启动一个只读静态服务器，并打开默认浏览器。
使用 http:// 而不是 file:// 打开游戏，可以让浏览器正常保存本地存档（星屑、天赋、解锁角色）。

用法：
    python launcher.py                启动并自动打开浏览器
    python launcher.py --no-browser   只启动服务，不打开浏览器
    python launcher.py --port 8765    指定端口
"""
import functools
import http.server
import os
import socketserver
import sys
import threading
import webbrowser

ROOT = os.path.dirname(os.path.abspath(__file__))


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = dict(http.server.SimpleHTTPRequestHandler.extensions_map)
    extensions_map.update({
        '.html': 'text/html; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.js': 'text/javascript; charset=utf-8',
        '.woff2': 'font/woff2',
        '.txt': 'text/plain; charset=utf-8',
        '.md': 'text/markdown; charset=utf-8',
    })

    def log_message(self, fmt, *args):  # 保持控制台干净
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def main():
    args = sys.argv[1:]
    port = 0
    if '--port' in args:
        try:
            port = int(args[args.index('--port') + 1])
        except Exception:
            port = 0
    handler = functools.partial(Handler, directory=ROOT)
    with Server(('127.0.0.1', port), handler) as httpd:
        actual = httpd.server_address[1]
        url = 'http://127.0.0.1:%d/index.html' % actual
        print('=' * 56)
        print('  星烬猎手 EMBERSTAR 本地服务已启动')
        print('  游戏地址：' + url)
        print('  保持本窗口开启；关闭窗口或按 Ctrl+C 即可停止。')
        print('  推荐使用 Edge / Chrome / Firefox，按 F11 可全屏游玩。')
        print('=' * 56)
        if '--no-browser' not in args:
            threading.Timer(0.5, lambda: webbrowser.open(url)).start()
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print('\n已停止，感谢游玩！')


if __name__ == '__main__':
    main()
