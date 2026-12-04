@echo off
title Atualizar - Dados360
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install\windows\atualizar-windows.ps1" %*
if errorlevel 1 pause
