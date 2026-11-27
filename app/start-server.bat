@echo off
rem Запуск через локальный сервер (нужно только для прямого подключения Google Drive API).
rem Для обычной работы достаточно открыть index.html двойным кликом.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1"
