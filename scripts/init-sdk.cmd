@echo off
if not defined QNX_SDK set "QNX_SDK=%USERPROFILE%\qnx800"
if not exist "%QNX_SDK%\qnxsdp-env.bat" exit /b 1
call "%QNX_SDK%\qnxsdp-env.bat"
