@echo off
setlocal

:: 检查是否已经安装了 serve 工具，如果没有则临时使用 npx
echo [DayTrack] 正在启动行迹录服务...

:: 启动后台静默服务并打开应用
start /min npx serve -s dist -l 3000
timeout /t 2 /nobreak > nul
start http://localhost:3000

echo [DayTrack] 已成功挂载！你可以关闭此窗口。
exit
