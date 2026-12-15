@echo off
setlocal
cd /d "%~dp0.."
call "%~dp0init-sdk.cmd"
if errorlevel 1 exit /b 1
if not exist qnx-demo\bin mkdir qnx-demo\bin
qcc -Vgcc_ntox86_64 -Wall -Wextra -Werror -O2 -o qnx-demo/bin/lens-demo qnx-demo/lens-demo.c
exit /b %errorlevel%
