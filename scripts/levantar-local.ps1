# Levanta todo en local en Windows: Supabase (dentro de WSL con Docker) y el frontend.
# Uso:  npm run local
# Requisitos: WSL con Ubuntu, Docker y el CLI de Supabase instalados dentro de WSL
# (ver INFORME_PRUEBAS.md).

$ErrorActionPreference = 'Stop'
$carpeta = (Get-Location).Path
$rutaWsl = wsl -d Ubuntu -- wslpath -a "$carpeta"

# WSL apaga su máquina virtual si no hay ninguna sesión abierta. Esta la mantiene viva.
Start-Process -FilePath 'wsl.exe' -ArgumentList '-d', 'Ubuntu', '--', 'sleep', 'infinity' -WindowStyle Hidden

Write-Host 'Iniciando Supabase local (la primera vez tarda varios minutos)...'
wsl -d Ubuntu -- bash -lc "cd '$rutaWsl' && supabase start -x vector,imgproxy,postgres-meta,supavisor"

if (-not (Test-Path '.env.local')) {
  Write-Host 'Creando .env.local para el Supabase local'
  # Es la clave pública fija que trae el Supabase local (supabase status la muestra)
  $lineas = @(
    'VITE_SUPABASE_URL=http://127.0.0.1:54321',
    'VITE_SUPABASE_ANON_KEY=sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH'
  )
  [System.IO.File]::WriteAllLines((Join-Path $carpeta '.env.local'), $lineas)
}

# Las pruebas del modo mesa necesitan la clave secreta LOCAL (nunca la de la nube)
if (-not (Select-String -Path '.env.local' -Pattern '^SUPABASE_SECRET_KEY=' -Quiet)) {
  $secreta = (wsl -d Ubuntu -- bash -lc "cd '$rutaWsl' && supabase status -o env" | Select-String '^SECRET_KEY=').ToString().Split('=',2)[1].Trim('"')
  Add-Content -Path '.env.local' -Value "SUPABASE_SECRET_KEY=$secreta"
}

Write-Host ''
Write-Host 'Abre estas direcciones:'
Write-Host '  Ingreso (equipos y admin): http://localhost:5173/quien-quiere-aprobar/'
Write-Host '  Pantalla general:          http://localhost:5173/quien-quiere-aprobar/#/pantalla'
Write-Host '  Claves de prueba: EQUIPO1 ... EQUIPO9 y ADMIN'
Write-Host ''
npm run dev
