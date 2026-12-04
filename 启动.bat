@echo off
setlocal
cd /d "%~dp0"
title 法术解析本地版（关掉本窗口即停止服务）
color 0F

where node >nul 2>nul
if errorlevel 1 goto NONODE

if not exist "dist\index.html" goto BUILD
goto RUN

:BUILD
echo.
echo [*] 首次运行：正在安装依赖并构建，大约 1-2 分钟，请稍等...
echo.
call npm install --no-audit --no-fund
call npm run build
echo.
goto RUN

:NONODE
echo.
echo [!] 没有找到 node 命令。
echo     请先安装 Node.js 后重新双击本文件：https://nodejs.org
echo.
pause
exit /b 1

:RUN
node serve.mjs
if errorlevel 2 goto ALREADY

echo.
echo 服务已停止，端口已释放。
goto END

:ALREADY
echo.
echo 本程序已经在另一个窗口里运行了，直接看浏览器里的页面即可。
echo 要停止服务，关掉那个显示「已启动」的窗口。

:END
pause
