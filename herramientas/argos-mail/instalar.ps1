# ARGOS Mail · instalador para Windows. Ejecuta en PowerShell, dentro de esta carpeta:  powershell -ExecutionPolicy Bypass -File .\instalar.ps1
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Write-Host 'Falta Node.js: instálalo desde https://nodejs.org (versión LTS) y vuelve a ejecutar.'; exit 1 }
Write-Host 'Instalando dependencias...'
npm install --omit=dev
npx playwright install chromium
if (-not (Test-Path .\config.json)) { Copy-Item .\config.ejemplo.json .\config.json; Write-Host 'Creé config.json: ábrelo y completa token y siteId.' }
# Solo tu usuario de Windows puede leer config.json (tiene el token) y la sesión del navegador.
icacls .\config.json /inheritance:r /grant:r "$($env:USERNAME):(R,W)" | Out-Null
# Tarea diaria a las 13:00 y a las 18:00 (horas en que la laptop suele estar encendida). Si estaba apagada a esa hora,
# corre apenas se encienda. Si ya hay una lectura en curso, la nueva se omite sola.
$accion = New-ScheduledTaskAction -Execute (Get-Command node).Source -Argument "`"$PSScriptRoot\argos-mail.mjs`"" -WorkingDirectory $PSScriptRoot
$disparo = @((New-ScheduledTaskTrigger -Daily -At 1:00pm), (New-ScheduledTaskTrigger -Daily -At 6:00pm))
$ajustes = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 6)
Register-ScheduledTask -TaskName 'ARGOS Mail' -Action $accion -Trigger $disparo -Settings $ajustes -Description 'Lectura diaria en solo lectura de los buzones de CAENE para ARGOS' -Force | Out-Null
Write-Host ''
Write-Host 'Listo. Pasos que faltan:'
Write-Host '  1) Completa config.json (token y siteId).'
Write-Host '  2) npm run iniciar-sesion   -> inicia sesión en SiteGround en la ventana que se abre.'
Write-Host '  3) npm run simular          -> revisa todo sin enviar nada y muestra cuántos correos son empresariales.'
Write-Host '  4) npm run leer             -> primera lectura real (la del histórico puede tardar horas).'
