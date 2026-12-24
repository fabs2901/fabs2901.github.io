@echo off
rem Macht die App ueber Tailscale nur fuer die eigenen Geraete erreichbar und startet sie kuenftig mit Windows.
set "TS=%ProgramFiles%\Tailscale\tailscale.exe"
if not exist "%TS%" (echo Bitte zuerst Tailscale installieren und anmelden: https://tailscale.com/download & pause & exit /b 1)
"%TS%" serve --bg 8734
if errorlevel 1 (echo Das hat nicht geklappt. Ist Tailscale angemeldet? & pause & exit /b 1)
set "AUTO=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\meine-ausgaben.bat"
> "%AUTO%" echo @echo off
>> "%AUTO%" echo set FINANZEN_OHNE_BROWSER=1
>> "%AUTO%" echo start "Meine Ausgaben" /min node "%~dp0bank\server.js"
echo.
echo Fertig. Diese Adresse am Handy oeffnen (Tailscale muss dort laufen):
"%TS%" serve status
pause
