# Decisiones tomadas durante la construcción

La especificación pide anotar aquí todo lo que no estaba definido y se decidió sin preguntar. Cada punto dice qué se decidió y por qué.

## Entorno

1. **Docker y Supabase dentro de WSL.** El computador no tenía Docker en Windows. Ubuntu en WSL sí tenía `sudo`, así que se instaló `docker.io` y el CLI de Supabase (binario v2.62.10) dentro de WSL. Los puertos de WSL se ven en Windows como `localhost`, así que Node, Vite y Playwright corren en Windows normalmente.
2. **WSL se mantiene despierto.** WSL apaga su máquina virtual cuando no hay ninguna sesión abierta, y con ella Supabase. `npm run local` deja un `wsl sleep infinity` oculto para evitarlo.
3. **Servicios de Supabase local reducidos.** En `supabase/config.toml` se apagaron Studio, Inbucket, Storage, Edge Runtime y Analytics, y `supabase start` excluye vector, imgproxy, postgres-meta y supavisor. El juego no los usa y así arranca más rápido.
4. **`esquema.sql` es el archivo que se edita** y la migración es una copia (`npm run sincronizar-esquema`). Una prueba verifica que ambos sean idénticos.
5. **Scripts adicionales**: `scripts/levantar-local.ps1` (`npm run local`), `scripts/reiniciar-base.ps1` (`npm run reiniciar-base`) y `scripts/sincronizar-esquema.js`. La carpeta `scripts/` no estaba en la estructura del repositorio, pero hacía falta para el "un solo comando".

## Base de datos y lógica

6. **Parámetros con prefijo `p_`** (`p_token`, `p_opcion`, …). En PL/pgSQL un parámetro llamado `token` choca con la columna `sesiones.token`. Las firmas son las de la especificación, solo cambia el nombre del parámetro.
7. **`where true` en DELETE/UPDATE masivos.** Supabase activa `safeupdate`, que rechaza DELETE y UPDATE sin WHERE cuando llegan por la API.
8. **`segundos_en_pausa` es `numeric(7,3)` y no `int`.** Con `int` se perderían hasta 0.99 s en cada pausa del público; con decimales el cronómetro se reanuda exactamente donde iba.
9. **Bloqueo de la fila `partida` (`FOR UPDATE`) en toda función que cambia el juego**, y después el bloqueo de la fila del duelo como pide la especificación. Siempre en ese orden para que no haya bloqueos cruzados. Con eso las acciones se ordenan una tras otra y "quién respondió primero" lo decide el servidor: el que obtiene el bloqueo primero.
10. **`verificar_tiempos()` nunca resuelve dentro de una acción que falla.** Si alguien responde cuando el tiempo ya venció, recibe "Se acabó el tiempo." y el duelo lo resuelve la siguiente llamada a `verificar_tiempos()` (que los clientes hacen cada 2 s). Así un error no deshace la resolución.
11. **Función extra `admin_configurar_tiempos(token, respuesta, votacion, llamada)`.** La sección 15.3 pide que las pruebas puedan bajar los tiempos. Es más seguro hacerlo con una RPC de administrador que con la clave `service_role`. El panel también muestra y permite cambiar los tiempos, con la advertencia de que en clase deben ser 60 / 60 / 20 (que son los valores por defecto).
12. **`aciertos` cuenta cada vez que un equipo gana 0.5**: acertar en su duelo, acertar como amigo y votar bien en el público. Así se cumple siempre `nota = mín(5.0, 1.0 + 0.5 × aciertos)` (salvo ajustes manuales), y la partida simulada lo verifica.
13. **El público puede pedirse dos veces en el mismo duelo** (una vez por cada equipo del duelo, porque cada comodín es por equipo). Cada votación es independiente y cada voto correcto suma 0.5.
14. **Los comodines se pueden usar con la llamada activa.** La especificación solo pide que el equipo esté en el duelo, no haya respondido y el estado sea `respondiendo`. Lo que la llamada bloquea es responder.
15. **El amigo también puede ser votante.** Si el equipo que llama pide después el público, el amigo vota como cualquier otro equipo que no está en el duelo.
16. **Responder una opción quitada por el 50:50 se rechaza** en el servidor ("Esa opción fue eliminada por el 50:50."), también cuando responde el amigo por el equipo que llamó.
17. **Desempate del "nivel más cercano".** Si se acaban las preguntas del nivel actual y hay dos niveles a la misma distancia (por ejemplo, nivel 2 sin preguntas y quedan de 1 y de 3), se elige el **más fácil**, porque la idea del juego es que sea fácil aprobar.
18. **Finalizar a mitad de un duelo** deja ese duelo sin resolver: nadie gana ni pierde por esa pregunta y las llamadas activas se cierran.
19. **El ajuste manual no finaliza la partida** aunque deje un solo equipo vivo, ni recalcula el nivel: eso solo pasa al resolver un duelo, como dice la especificación. Rango aceptado: vidas 0–9 y nota 0.0–5.0 (se redondea a una décima).
20. **"Nueva partida" borra también el historial y los duelos**, pero antes guarda en `resultados_guardados` las notas **y** el historial completo. Las sesiones de los equipos se conservan, para que nadie tenga que volver a ingresar.
21. **Varias sesiones de administrador a la vez.** La regla de una sesión activa es para los equipos (las claves están en el tablero). El moderador puede abrir el panel en más de un dispositivo.
22. **"Sesión activa" = la sesión existe**, no depende del latido. Si un equipo cierra el navegador sin más, sigue "conectado" hasta que el moderador pulse **Liberar sesión**. Es lo más seguro contra quien copie la clave del tablero.
23. **Conectado = latido en los últimos 25 s** (el latido es cada 10 s, así que se tolera perder uno). Si hay sesión pero no hay latido, el panel dice "Sin señal".
24. **Explicación de hasta 250 caracteres.** La especificación dice "máximo unos 200"; se acepta un pequeño margen para no rechazar una explicación de 205 caracteres.
25. **El área se reconoce sin importar tildes ni mayúsculas** ("integracion" se guarda como "Integración").
26. **`estado_admin` incluye `copias`** (las últimas 10 de `resultados_guardados`) y el panel permite descargar cada una en CSV. Así el moderador puede recuperar las notas guardadas antes de reiniciar.
27. **`estado_equipo` incluye `es_correcta` de la respuesta propia** (y `responder` la devuelve). No revela la opción correcta: solo le dice al equipo si su propia respuesta estuvo mal, que es lo que la pantalla debe mostrar ("Respuesta incorrecta — esperando al rival"). El campo `correcta` no aparece antes de resolver.

## Interfaz

28. **CSV con coma decimal** (`2,5`) además de BOM UTF-8 y `;`, porque Excel en español (Colombia) usa coma como separador decimal y así la nota queda como número.
29. **El CSV del historial** tiene las columnas `momento;tipo;detalle`, con el detalle en JSON.
30. **Pantalla general durante la votación**: además del aviso "Tiempo pausado — votación del público" y la cuenta regresiva, muestra el VS y el enunciado (sin opciones ni resultados), para que el salón no pierda el contexto.
31. **Pantalla general en `finalizada`**: muestra el ganador, el empate o "Partida finalizada", sin notas.
32. **Los corazones de las vidas son SVG** dibujados en el código, no emojis ni imágenes.
33. **La pantalla de equipo en `presentando_duelo`** muestra "¡Te toca!" y el VS, para que el equipo se prepare antes de que arranque el tiempo.
34. **Botón "Salir" solo en el panel de administración.** A los equipos no se les dio para evitar que salgan por error; si cambian de dispositivo, el moderador libera la sesión.
35. **Ruta base `/quien-quiere-aprobar/`** en `vite.config.js`. Si el repositorio se llama distinto hay que cambiarla (está explicado en el README).
36. **Versiones fijadas**: React 18, React Router 6, Vite 6, Vitest 3, Playwright 1.x y supabase-js 2.

## Modo mesa (30 de noviembre de 2026)

37. **Niveles por posición: 1, 1, 1, 1, 1, 2.** La regla pedía priorizar nivel 1 con máximo 1 o 2 de nivel 2. Se eligió una sola de nivel 2, al final, para que la gente aprenda y gane. Si se acaban las preguntas de un nivel, se toma la del nivel más cercano que no se haya usado en esa partida.
38. **Dos funciones RPC extra además de las pedidas: `mesa_estado(id)` y `mesa_siguiente(id)`.** `mesa_estado` es la que permite continuar después de recargar. `mesa_siguiente` arranca el reloj de la siguiente pregunta solo cuando la persona toca "Siguiente"; si se arrancara al responder, el tiempo correría mientras lee la explicación.
39. **Tolerancias del reloj:** el aviso de "se acabó el tiempo" que manda el celular se acepta desde 1 s antes del límite (relojes distintos). Una respuesta que llega hasta 2 s tarde (demora de la red) todavía cuenta; después cuenta como tiempo agotado. Si el celular se apaga, `mesa_estado` aplica el tiempo agotado cuando la persona vuelve.
40. **El id de la partida (uuid al azar) es la única credencial del jugador.** No hay clave: cualquiera con el QR juega, y nadie puede ver ni tocar la partida de otro sin conocer su id.
41. **La partida sin terminar cuenta como intento** y su nota (que solo sube) entra en la mejor nota. El promedio del panel usa solo las partidas terminadas.
42. **En el CSV del profesor, el nombre que aparece es el de la última vez que la persona lo escribió.** La agrupación usa el nombre en minúsculas, sin tildes (también ñ → n) y sin espacios dobles, más el equipo: "María José" del Equipo 2 y "maria  jose" del Equipo 2 son la misma persona; la del Equipo 3 es otra.
43. **Tiempo configurable solo para pruebas** (`mesa_configuracion.segundos_pregunta`, 60 por defecto). Cada partida guarda sus segundos al empezar, así un cambio no afecta a quien ya está jugando.
44. **El panel abre en la pestaña "Modo mesa"** y recuerda la última pestaña en la sesión del navegador. El botón "Abrir pantalla general" se movió a la pestaña "Modo duelos".
45. **Botón "Borrar todas" del modo mesa** (escribiendo `BORRAR`), para limpiar los ensayos antes de la clase.
46. **El 50:50 se gasta aunque después se cambie la pregunta**, porque cada comodín es una vez por partida.
47. **Las pruebas usan la clave secreta del Supabase local** (la fija de desarrollo) solo para leer la respuesta correcta y poder jugar partidas completas. El navegador nunca la usa.
