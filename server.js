#!/usr/bin/env node
/* 星烬猎手 EMBERSTAR 备用本地启动器（没有 Python 时使用）
 * 用法：node server.js [--no-browser]
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const ROOT = __dirname;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
};

const server = http.createServer((req, res) => {
  let urlPath;
  try { urlPath = decodeURIComponent(req.url.split('?')[0]); } catch (e) { res.writeHead(400); return res.end('Bad request'); }
  if (urlPath === '/') urlPath = '/index.html';
  const filePath = path.join(ROOT, path.normalize(urlPath));
  if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
});

server.listen(0, '127.0.0.1', () => {
  const port = server.address().port;
  const url = 'http://127.0.0.1:' + port + '/index.html';
  console.log('========================================================');
  console.log('  星烬猎手 EMBERSTAR 本地服务已启动');
  console.log('  游戏地址：' + url);
  console.log('  保持本窗口开启；关闭窗口或按 Ctrl+C 即可停止。');
  console.log('========================================================');
  if (!process.argv.includes('--no-browser')) {
    const cmd = process.platform === 'win32' ? 'start "" "' + url + '"' : (process.platform === 'darwin' ? 'open "' + url + '"' : 'xdg-open "' + url + '"');
    exec(cmd);
  }
});
