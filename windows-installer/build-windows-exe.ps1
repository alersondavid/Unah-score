# Script PowerShell para compilar el instalador local .exe (Windows 10 y Windows 11)
$ErrorActionPreference = "Stop"

Write-Host "Instalando dependencias de Electron y NSIS..." -ForegroundColor Cyan
Set-Location $PSScriptRoot
npm install

Write-Host "Compilando instalador UNAH Score Setup (.exe) para Windows 10/11..." -ForegroundColor Yellow
npm run dist:win

Write-Host "Listo! Revisa la carpeta dist-win\ para encontrar el archivo .exe con asistente de instalación." -ForegroundColor Green
