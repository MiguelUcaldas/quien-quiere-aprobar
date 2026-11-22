# Deja la base local desde cero: copia esquema.sql a la migración y ejecuta
# `supabase db reset` dentro de WSL (aplica la migración y seed.sql).
# Uso:  npm run reiniciar-base

$ErrorActionPreference = 'Stop'
node scripts/sincronizar-esquema.js
$rutaWsl = wsl -d Ubuntu -- wslpath -a "$((Get-Location).Path)"
wsl -d Ubuntu -- bash -lc "cd '$rutaWsl' && supabase db reset"
