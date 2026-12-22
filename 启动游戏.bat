@echo off
chcp 65001 >nul
cd /d %~dp0
echo 正在启动《城市清理工》本地服务器...
start "" http://localhost:8353
python serve.py 8353
