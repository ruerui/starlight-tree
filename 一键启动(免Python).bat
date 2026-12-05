@echo off
chcp 65001 >nul
cd /d "%~dp0"

set PORT=8932
set URL=http://127.0.0.1:%PORT%/

echo ✨ 正在点亮星钻圣诞树：%URL%
echo 关闭本窗口即可停止服务。

start "" "%URL%"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0本地服务器.ps1" -Port %PORT%
pause