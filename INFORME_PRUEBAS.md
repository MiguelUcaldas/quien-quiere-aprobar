# Informe de pruebas

## Actualización del 30 de noviembre de 2026: modo mesa

`npm run probar-todo` termina con código 0 partiendo de una base recién reiniciada (`npm run reiniciar-base`).

| Grupo | Archivo | Pasan | Fallan |
|---|---|---|---|
| Unitarias | `pruebas/unitarias.test.js` | 12 | 0 |
| Servidor, modo duelos | `pruebas/servidor.test.js` | 37 | 0 |
| Servidor, modo mesa | `pruebas/mesa.test.js` | 16 | 0 |
| Construcción | `npm run build` | sin errores | — |
| Punta a punta, duelos | `pruebas/e2e/juego.spec.js` | 2 | 0 |
| Punta a punta, modo mesa (celular 390×844) y página del QR | `pruebas/e2e/mesa.spec.js` | 2 | 0 |

Antes de empezar el modo mesa se corrieron las pruebas del modo duelos: todas pasaron (ver [DEUDA_TECNICA.md](DEUDA_TECNICA.md)).
La E2E de duelos solo se ajustó para hacer clic en la pestaña "Modo duelos" del panel.

**Qué cubren las pruebas del modo mesa (`pruebas/mesa.test.js`):**

- Registro: nombre vacío y equipo fuera de 1 a 10 se rechazan; empieza con 3 vidas, nota 2.0 y sin `correcta` ni `explicacion`.
- `anon` no puede leer `partidas_mesa`; las funciones del panel exigen la sesión del administrador.
- Partida ganada: 6/6 = 5.0, niveles 1, 1, 1, 1, 1, 2, sin preguntas repetidas; terminada no acepta más respuestas.
- Partida perdida por 3 errores (termina en la pregunta 3 con 2.0) y partida mixta (4 aciertos = 4.0, 1 vida).
- Tiempo agotado: el aviso antes de tiempo se rechaza; después quita una vida; una respuesta correcta que llega tarde cuenta como error; si el celular no avisa, `mesa_estado` lo aplica.
- 50:50: quita 2 incorrectas, una sola vez, no deja responder una quitada.
- Cambiar pregunta: otra distinta del mismo nivel, sin perder vida, reloj nuevo, una sola vez y no vuelve a salir.
- Recarga: `mesa_estado` devuelve exactamente la misma vista (resultado o pregunta con el mismo reloj).
- 20 partidas simultáneas con `Promise.all`: cada una con su nombre, equipo, nota, vidas y aciertos esperados.
- CSV del profesor: agrupa "María José Pérez", "  maria   jose PEREZ " y "MARÍA JOSÉ PÉREZ" del Equipo 2 en una fila con la mejor nota (4,5) y 3 intentos; el mismo nombre en el Equipo 3 es otra persona; orden por equipo y nombre; BOM y `;`. Contadores del panel (personas, partidas, promedio).

**Punta a punta (`pruebas/e2e/mesa.spec.js`)**: en un celular 390×844, registro → 50:50 → cambiar pregunta → recarga a mitad de pregunta → un error → 6 preguntas → "Tu nota: 4.5" → recarga en la pantalla final → "Jugar otra vez" (conserva nombre y equipo) → segundo intento a medias. Luego el panel: contadores, tabla, descarga de ambos CSV (se revisan los bytes) y cambio a la pestaña de duelos. Capturas en `pruebas/capturas/mesa/`.

**Borrar una partida:** borrar una no cambia las demás (siguen iguales y jugables), la borrada desaparece para el celular, y un token de equipo, uno inventado o el id de la propia partida no pueden borrar. En el panel se prueba el "No" y el "Sí" de la confirmación en la fila.

**Página del QR:** en 1366×768 el QR ocupa más del 55 % del alto sin desplazamiento, no hay botones ni enlaces, y la imagen se **lee de verdad** con jsQR (portátil y celular) y da `origin + pathname + #/mesa`. El botón "Ver QR" abre `#/qr` en otra pestaña con `rel="noopener"`.

**Banco real:** `preguntas/preguntas.json` (60 preguntas: 40 / 15 / 5, las 7 áreas) pasa `validarArchivoPreguntas` sin errores y `admin_cargar_preguntas` del servidor carga las 60.

---

## Informe original (22 de noviembre de 2026, modo duelos)

Fecha: 22 de noviembre de 2026. Todo se probó **en local**: Supabase local (Docker dentro de WSL Ubuntu) y el frontend con Vite. No se subió nada a GitHub ni a un Supabase en la nube.

## Resultado

`npm run probar-todo` termina con código de salida 0, partiendo de una base recién reiniciada (`npm run reiniciar-base`).

| Grupo | Archivo | Pasan | Fallan |
|---|---|---|---|
| Unitarias (validador del JSON, CSV, reloj) | `pruebas/unitarias.test.js` | 12 | 0 |
| Lógica del servidor (RPC contra Supabase local) | `pruebas/servidor.test.js` | 37 | 0 |
| Construcción | `npm run build` | sin errores ni advertencias | — |
| Punta a punta (Playwright, 11 navegadores a la vez) | `pruebas/e2e/juego.spec.js` | 2 | 0 |
| **Total** | | **51** | **0** |

Estabilidad: después de las correcciones de abajo, las pruebas del servidor pasaron en 4 corridas (con y sin reiniciar la base) y las de punta a punta en 9 corridas seguidas.

## Qué se probó (sección 14 de la especificación)

| # | Punto | Dónde se prueba |
|---|---|---|
| 1 | Ingreso con clave correcta e incorrecta, segundo ingreso rechazado ("Este equipo ya está conectado"), "Liberar sesión" deja entrar de nuevo y el token viejo deja de servir. Mayúsculas y espacios no importan | servidor + e2e |
| 2 | Recargar la pestaña de un equipo a mitad de duelo vuelve al mismo estado (incluido el 50:50) | servidor + e2e (`reload()`) |
| 3 | Los 5 casos de la tabla 3.4, con vidas, notas y texto del desenlace exactos | servidor (5 pruebas) |
| 4 | Dos respuestas correctas lanzadas con `Promise.all`: siempre gana exactamente una (3 rondas) | servidor |
| 5 | 50:50 solo cambia la vista de quien lo usó; rival y pantalla general sin cambios; no se puede elegir una opción quitada | servidor + e2e |
| 6 | Público: pausa y reanuda con el tiempo correcto (la pausa no consume tiempo), votan equipos eliminados, cierre anticipado al votar los 7 y cierre por tiempo, solo quien lo pidió ve los porcentajes, los votantes que acertaron suman 0.5 al resolver (no al votar) | servidor (2 pruebas) + e2e |
| 7 | Llamada: suma exactamente los segundos configurados, el amigo eliminado responde, si acierta suman ambos, si falla hay rebote, si no responde cuenta como no respondido, el rival puede responder mientras tanto, un amigo no puede estar en dos llamadas, el amigo respeta el 50:50 de quien llama | servidor (6 pruebas) + e2e |
| 8 | Los 3 comodines en la misma pregunta y luego deshabilitados por el resto de la partida | servidor |
| 9 | Nota nunca pasa de 5.0, vidas nunca bajan de 0, ajustes fuera de rango rechazados | servidor |
| 10 | Nivel sube a 2 y a 3, nunca baja; si se acaban las del nivel se toma el más cercano | servidor (2 pruebas) |
| 11 | Ganador único, empate (los dos últimos caen a la vez) y finalización manual | servidor (3 pruebas) + e2e |
| 12 | CSV de notas: BOM UTF-8, `;`, cabecera `equipo;nota;vidas;aciertos;estado`, tildes, coma decimal. Se descarga desde el navegador y se revisan los bytes | unitarias + e2e |
| 13 | "Nueva partida" sin `REINICIAR` no hace nada; con `REINICIAR` guarda la copia antes de borrar | servidor |
| 14 | Ninguna respuesta de `estado_equipo` ni `estado_pantalla` contiene el campo `correcta` antes de resolver (revisado para los 9 equipos en varios momentos: con 50:50, con fallo, durante la votación y como amigo). El admin sí la ve | servidor |

Además:

- **Seguridad:** `anon` no puede leer ninguna tabla salvo `partida` (que no tiene `correcta`); las funciones internas (`resolver_duelo`, `aplicar_cambio`, etc.) no se pueden llamar; un equipo no puede usar funciones de administrador.
- **Carga de preguntas:** valida cada pregunta, reporta los errores por pregunta (nivel, área, opciones, correcta, explicación larga, id repetido), carga solo las válidas y actualiza las que ya existen.
- **Partida completa simulada:** 9 equipos responden al azar, usan comodines al azar y a veces no responden, hasta que la partida termina sola. Al final se reconstruyen vidas, notas y aciertos de cada equipo a partir del historial y se comparan con la base: cuadran exactamente, y `nota = mín(5.0, 1.0 + 0.5 × aciertos)` para todos.
- **Realtime:** se verificó a mano que un cambio en `partida` llega por Realtime en unos 170 ms. Si Realtime pierde un evento, cada cliente vuelve a pedir su estado cada 3 s.
- **Tiempos de producción:** al terminar, las pruebas dejan la partida en 60 / 60 / 20 (verificado).

## Problemas encontrados y corregidos durante las pruebas

1. **`DELETE requires a WHERE clause`**: Supabase rechaza DELETE/UPDATE sin WHERE cuando llegan por la API. Se agregó `where true` en `admin_nueva_partida`.
2. **Carga de preguntas fallaba con "malformed array literal"**: `text[] || 'texto'` se interpretaba como arreglo. Se cambió por `array_append`.
3. **Supabase se caía a mitad de las pruebas**: WSL apaga su máquina virtual cuando no hay sesiones abiertas. `npm run local` deja un proceso de WSL vivo.
4. **Dos fallos intermitentes en las pruebas de punta a punta, ambos de la prueba y no de la app**: (a) cuando el equipo sorteado era el Equipo 1, la prueba liberaba su sesión y luego esperaba ver su nota en la pestaña que justamente había quedado sin sesión; (b) la prueba consultaba el estado justo después del clic en "Siguiente duelo", antes de que el servidor lo procesara. Se corrigieron las pruebas sin debilitarlas.

## Capturas (`pruebas/capturas/`)

| Archivo | Vista |
|---|---|
| `01_pantalla_sin_iniciar.png` | Pantalla general antes de empezar (1920×1080) |
| `02_ingreso.png` | Ingreso con clave |
| `03_equipo_ya_conectado.png` | Segundo ingreso rechazado |
| `04_pantalla_presentando_duelo.png` | "Equipo X VS Equipo Y" |
| `05_pantalla_respondiendo.png` | Pregunta, opciones y cronómetro en el proyector |
| `06_equipo_en_duelo.png` | Equipo en duelo (celular 390×844) |
| `07_equipo_esperando_turno.png` | "Aún no es tu turno" |
| `08_equipo_despues_5050.png` | 50:50 aplicado, comodín tachado |
| `09_pantalla_votacion.png` | "Tiempo pausado — votación del público" |
| `10_equipo_votando.png` | Equipo votando como público |
| `11_equipo_voto_registrado.png` | "Voto registrado" |
| `12_equipo_resultado_publico.png` | Barras de porcentajes (solo quien lo pidió) |
| `13_equipo_rival_fallo.png` | "¡Tu rival falló! Es tu turno" |
| `14_pantalla_rival_fallo.png` | "Equipo X falló — turno de Equipo Y" |
| `15_pantalla_resultado.png` | Opción correcta, desenlace y explicación |
| `16_equipo_correcto.png` | "¡Correcto! +0.5" |
| `17_equipo_incorrecto.png` | "Incorrecto — pierdes una vida" |
| `18_equipo_voto_correcto.png` | "Tu voto fue correcto: +0.5" |
| `19_admin.png` | Panel de administración completo |
| `20_pantalla_finalizada.png` | "Partida finalizada" |
| `21_equipo_finalizada.png` | Nota final del equipo |
| `22_equipo_eliminado.png` | Mensaje de equipo eliminado |
| `23_equipo_eligiendo_amigo.png` | Elegir amigo (los del duelo deshabilitados) |
| `24_equipo_amigo.png` | "Estás ayudando al Equipo X" |
| `25_pantalla_ganador.png` | "¡Ganador: Equipo X!" |

## Problemas conocidos y límites

- **Docker vive dentro de WSL**, no en Docker Desktop. Si se reinicia Windows, `npm run local` vuelve a arrancar todo (Docker arranca solo con WSL). Si `supabase start` falla, abre Ubuntu y ejecuta `sudo systemctl start docker`.
- **Primer evento de Realtime tras reiniciar la base**: la primera suscripción después de `supabase db reset` puede tardar unos segundos en recibir eventos. Mientras tanto el sondeo cada 3 s mantiene todo al día.
- **Varios equipos en un mismo navegador**: la sesión se guarda en `localStorage`, así que dos pestañas normales del mismo navegador comparten la sesión. Para probar varios equipos en un computador usa ventanas de incógnito o perfiles distintos. En clase cada equipo usa su propio dispositivo.
- **No probado contra un Supabase en la nube**, porque la especificación pide no desplegar. El esquema es el mismo que el de la migración local; las diferencias posibles (por ejemplo, la publicación de Realtime) están cubiertas en los pasos del README.
- **Navegadores probados**: Chromium (Playwright). No se probó en Safari de iPhone.

## Cómo verlo funcionando en local (un comando)

Con WSL, Docker y el CLI de Supabase ya instalados (pasos en el README):

```powershell
npm install
npm run local
```

Luego abre <http://localhost:5173/quien-quiere-aprobar/> (claves `EQUIPO1`…`EQUIPO9` y `ADMIN`) y la pantalla general en <http://localhost:5173/quien-quiere-aprobar/#/pantalla>.

Para repetir todas las pruebas: `npm run reiniciar-base` y luego `npm run probar-todo`.
