# Deuda técnica

Registro de fallos conocidos que **no** se corrigen ahora. Prioridad actual: el modo mesa
(ver la sección 13 de ESPECIFICACION.md y DECISIONES.md).

## Diagnóstico del modo duelos — 30 de noviembre de 2026

Se corrieron todas las pruebas existentes contra el Supabase local antes de empezar el modo mesa.

| Prueba | Resultado |
|---|---|
| `npm run probar-unitarias` | 12 de 12 pasan |
| `npm run probar-servidor` | 37 de 37 pasan |
| `npm run probar-e2e` (duelos) | 2 de 2 pasan |

No se encontraron fallos del modo duelos.

## Observaciones (no son fallos del juego)

### Las pruebas del servidor fallan con `TypeError: fetch failed` si WSL se apaga

- **Qué pasa:** la primera corrida dio 33 pruebas con `fetch failed`.
- **Cómo reproducirlo:** levantar Supabase con `supabase start` desde una terminal que se cierra,
  esperar a que WSL apague su máquina virtual y correr `npm run probar-servidor`.
- **Qué se sospecha:** WSL apaga la máquina virtual cuando no queda ninguna sesión abierta y,
  al volver, la base arranca en modo recuperación. `npm run local` ya lo evita con
  `wsl -d Ubuntu -- sleep infinity`; `npm run reiniciar-base` no. Solución sugerida: abrir ese
  mismo `sleep infinity` en `reiniciar-base.ps1` o correr las pruebas después de `npm run local`.
