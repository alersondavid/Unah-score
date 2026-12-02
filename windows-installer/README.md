# Instalador Local Windows 10 y Windows 11 (.exe con Asistente NSIS)

Esta carpeta contiene el proyecto Electron + NSIS configurado para generar el archivo ejecutable **`UNAH Score Setup 1.0.0.exe`** compatible con **Windows 10** y **Windows 11**, con asistente gráfico de instalación en español, ícono Pumas UNAH y actualizaciones automáticas.

## Requisitos en Windows 10 / Windows 11
- Node.js 20 o superior instalado.

## Cómo generar el archivo `.exe`
1. Abre PowerShell en la carpeta `windows-installer`.
2. Ejecuta:
   ```powershell
   .\build-windows-exe.ps1
   ```
3. El instalador final quedará en `windows-installer/dist-win/UNAH Score Setup 1.0.0.exe`.
