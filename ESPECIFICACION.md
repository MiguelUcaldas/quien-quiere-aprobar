# Especificación: "Desafío PMBOK — Gestión de Proyectos según PMBOK® 6ª edición"

> El juego se llamaba "¿Quién quiere aprobar? — Edición PMBOK"; el 30 de noviembre de 2026 se cambió el nombre (ver la sección 17).

Juego multijugador en tiempo real, al estilo de un concurso de preguntas, para la exposición del **Equipo 10 — Gestión de Proyectos según PMBOK (demás gestiones)**. Se juega en vivo en clase. Hay 9 equipos que compiten y el Equipo 10 modera.

Este documento es la fuente de verdad para construir la aplicación. Si algo no está aquí, pregunta antes de inventarlo.

---

## 1. Resumen

- 9 equipos (1 al 9) compiten. El Equipo 10 **no juega**: controla la partida desde un panel de administración.
- Hay **tres tipos de pantalla**:
  1. **Pantalla general** (se proyecta en el salón): muestra la pregunta, el duelo actual, el cronómetro y el resultado.
  2. **Pantalla de cada equipo** (un dispositivo por equipo): muestra sus opciones, sus comodines, sus vidas y su nota.
  3. **Panel de administración** (Equipo 10): controla el avance, ve todo y exporta las notas.
- Cada ronda es un **duelo** entre 2 equipos vivos elegidos al azar. Cada equipo tiene 3 vidas. Gana el último que quede vivo.
- Es una **actividad evaluativa**. Todos empiezan con **1.0**, cada acierto suma **0.5** y el máximo es **5.0**. La idea es que sea fácil aprobar.
- Duración prevista: entre 1 hora y 1 hora y cuarto.

## 2. Stack técnico

| Pieza | Elección | Motivo |
|---|---|---|
| Frontend | Vite + React (JavaScript, sin TypeScript) | Tres vistas que se redibujan con el estado; es simple de mantener |
| Ruteo | `HashRouter` (`#/equipo`, `#/admin`, `#/pantalla`) | GitHub Pages no soporta rutas del lado del servidor |
| Backend | Supabase, plan gratuito: Postgres + Realtime + funciones RPC | Tiempo real gratis y lógica protegida en el servidor |
| Despliegue | GitHub Pages con GitHub Actions | Gratis |
| Exportación | CSV con BOM UTF-8 y separador `;` | Abre bien en Excel en español (Colombia) |

### Principios no negociables

1. **Toda la lógica del juego vive en el servidor**, en funciones Postgres `SECURITY DEFINER` llamadas por RPC. El cliente solo muestra el estado y envía intenciones (responder, usar comodín, votar).
2. **La respuesta correcta nunca llega al navegador** antes de que el duelo se resuelva. La tabla `preguntas` no tiene permiso `SELECT` para `anon`.
3. **"Quién respondió primero" lo decide el servidor** con `now()` y un bloqueo de fila (`SELECT ... FOR UPDATE` sobre el duelo). El reloj de los dispositivos no cuenta.
4. **El banco de preguntas no se publica** en el repositorio ni en GitHub Pages. Se sube desde el panel de administración (ver sección 9).
5. **Las claves no se publican** en el repositorio. Se insertan a mano en Supabase (ver sección 10).

### Estilo de código

- Nombres de variables, funciones, tablas y columnas **en español legible**: `vidasRestantes`, `responderPregunta`, `equipo_amigo`.
- Código sencillo, que parezca escrito por un estudiante cuidadoso. Comentarios solo donde aporten. Sin emojis en el código. Sin abstracciones innecesarias.
- Textos de la interfaz en español de Colombia.

## 3. Reglas del juego (detalladas)

### 3.1 Inicio de partida
- 9 equipos con **3 vidas** y **nota 1.0** cada uno, y con 3 comodines disponibles: **50:50**, **Público** y **Llamada a un amigo**.
- Nivel de dificultad inicial: **1**.

### 3.2 Sorteo del duelo
- El administrador pulsa **"Siguiente duelo"**. El servidor elige al azar 2 equipos **vivos** (vidas > 0) y distintos entre sí.
- Un equipo **puede salir sorteado varias veces**, incluso en duelos seguidos. No hay rotación obligatoria.
- El servidor elige una pregunta no usada del **nivel actual** (ver 3.7).
- La pantalla general muestra "Equipo X VS Equipo Y". Cuando el administrador pulsa **"Lanzar pregunta"**, arrancan los **60 segundos**.

### 3.3 Responder (con bloqueo y rebote)
- Los dos equipos del duelo ven la pregunta y 4 opciones y pueden responder en cualquier momento.
- **Si el primero en responder acierta**, bloquea al otro y el duelo se resuelve de inmediato.
- **Si el primero en responder falla**, no bloquea. Es como si no hubiera contestado: ya no puede volver a responder, pero el otro equipo puede contestar con el tiempo que quede. La pantalla del otro equipo y la general muestran "Equipo X falló — turno de Equipo Y".
- Cada equipo responde **una sola vez** por duelo.

### 3.4 Tabla de resultados del duelo

| Caso | Vidas | Nota |
|---|---|---|
| X responde primero y **acierta** | Y pierde 1 | X suma 0.5 |
| X **falla**, Y **acierta** | X pierde 1 | Y suma 0.5 |
| X **falla**, Y **falla** | Ambos pierden 1 | — |
| X **falla**, Y **no responde** antes de que acabe el tiempo | Ambos pierden 1 (uno por fallar y el otro por no contestar) | — |
| **Nadie** responde en 60 s | Ambos pierden 1 | — |

Además, al resolver se suman las décimas del público y de la llamada a un amigo (ver 3.5). Las vidas nunca bajan de 0 y la nota nunca pasa de 5.0.

### 3.5 Comodines
- Cada equipo tiene **una vez por partida** cada comodín. Puede usar **varios o todos en la misma pregunta**, pero los gastados no vuelven.
- Solo los puede usar un equipo que está en el duelo, que todavía no ha respondido y mientras el duelo está en estado `respondiendo`.
- **El efecto de un comodín solo se ve en la pantalla de quien lo usó.** No aparece ni en la pantalla general ni en la del rival, con las excepciones indicadas abajo.

**50:50**
- El servidor quita 2 opciones incorrectas al azar. Solo la pantalla del equipo que lo usó las oculta.
- Si después ese mismo equipo usa la Llamada a un amigo, el amigo también ve solo las 2 opciones que quedan.

**Público**
- Los "votantes" son **todos los demás equipos que no están en el duelo**, estén vivos o eliminados. El Equipo 10 no vota.
- **El cronómetro del duelo se pausa** para los dos equipos. Nadie puede responder ni usar comodines durante la votación.
- Los votantes tienen **60 segundos** para votar. En su pantalla aparece la pregunta con las 4 opciones completas. La votación se cierra antes si todos los votantes ya votaron.
- Al cerrar, el equipo que pidió el comodín ve en **su** pantalla los porcentajes por opción, en un gráfico de barras. El cronómetro del duelo se reanuda con los segundos que le quedaban.
- La pantalla general solo muestra "Tiempo pausado — votación del público" y la cuenta regresiva de la votación, sin resultados.
- **Cada votante que eligió la opción correcta suma 0.5** a su nota. Esto también aplica a los equipos eliminados. Las décimas se asignan cuando se resuelve el duelo, no al votar.

**Llamada a un amigo**
- El equipo elige a **cualquier otro equipo** que no esté en el duelo, **aunque esté eliminado**.
- El cronómetro **no se pausa**, pero **se le suman 20 segundos**. Esos segundos aplican al duelo completo, así que el rival también los aprovecha.
- La pantalla del amigo muestra "Estás ayudando al Equipo X", la pregunta, las opciones (respetando el 50:50 si el equipo que llama lo usó) y el cronómetro.
- Mientras la llamada está activa, el equipo que llamó **no puede responder él mismo**. **La respuesta del amigo cuenta como la respuesta del equipo que llamó**, con la hora en que el amigo respondió.
- Mientras tanto, el rival **sí puede responder**, así que la velocidad sigue importando.
- Si el amigo acierta, **suman 0.5 tanto el equipo que llamó como el amigo**, y se aplica la tabla 3.4 como un acierto del equipo que llamó.
- Si el amigo falla, cuenta como un fallo del equipo que llamó y hay rebote.
- Si el amigo no responde antes de que se acabe el tiempo, cuenta como que el equipo que llamó no respondió.
- Un equipo no puede ser amigo de dos llamadas al mismo tiempo. Si ya está ocupado, el servidor rechaza la llamada y la interfaz deja elegir otro equipo.

### 3.6 Fin de partida
- Después de cada duelo:
  - Si queda **exactamente 1 equipo vivo**, es el **ganador** y la partida pasa a `finalizada`.
  - Si quedan **0 equipos vivos** (los dos últimos cayeron a la vez), es un **empate** entre esos dos y la partida pasa a `finalizada`.
- El administrador puede **finalizar la partida en cualquier momento**, aunque no haya ganador. Por ejemplo, si se acaba la hora.
- Al finalizar, **cada equipo queda con la nota que haya sumado**. No hay bonificación por ganar.

### 3.7 Escalado de dificultad (automático)
Las preguntas tienen `nivel` 1, 2 o 3. Después de resolver cada duelo, el servidor recalcula el nivel según la **nota mínima entre los 9 equipos** (vivos y eliminados):

| Condición | Nivel |
|---|---|
| Algún equipo tiene menos de 2.0 | 1 (fácil) |
| Todos tienen 2.0 o más | 2 (medio) |
| Todos tienen 3.0 o más (todos aprobaron) | 3 (difícil) |

El nivel **nunca baja**. Si se acaban las preguntas del nivel actual, se toman preguntas no usadas del nivel más cercano. Si se acaban todas, se reutilizan las del nivel actual, empezando por las que se usaron hace más tiempo.

## 4. Estados de la partida

```
sin_iniciar
   └─ [admin: Siguiente duelo] → presentando_duelo
presentando_duelo
   └─ [admin: Lanzar pregunta] → respondiendo (60 s)
respondiendo
   ├─ [comodín Público] → votacion_publico (pausa) → [60 s o todos votaron] → respondiendo (reanuda)
   └─ [acierto que bloquea / ambos respondieron / tiempo agotado] → mostrando_resultado
mostrando_resultado
   ├─ [queda 1 vivo o 0 vivos] → finalizada
   └─ [admin: Siguiente duelo] → presentando_duelo
cualquier estado
   └─ [admin: Finalizar partida] → finalizada
```

## 5. Pantallas

### 5.1 Ingreso (`#/`)
- Un solo campo, "Clave", y el botón "Entrar".
- Según la clave, lleva a `#/equipo` (equipos 1 al 9) o a `#/admin` (Equipo 10).
- El token de sesión se guarda en `localStorage`. Si el equipo recarga la página, vuelve directo a su vista con todo intacto.
- **Una sesión activa por equipo.** Si alguien intenta entrar con una clave que ya tiene sesión activa, se rechaza con el mensaje "Este equipo ya está conectado". El administrador puede "Liberar sesión" de un equipo, por ejemplo si cambió de dispositivo. Esto es necesario porque las claves se anotan en el tablero a la vista de todos.

### 5.2 Pantalla general (`#/pantalla`, pública, solo lectura)
Pensada para proyector: letra muy grande, alto contraste y nada interactivo.
- `sin_iniciar`: título del juego y "Esperando que inicie la partida".
- `presentando_duelo`: "Equipo X VS Equipo Y" en grande.
- `respondiendo`: el VS arriba, el enunciado, las 4 opciones (A–D) y un cronómetro grande. Si alguien falló, muestra "Equipo X falló — turno de Equipo Y". **Nunca refleja el 50:50 ni la llamada.**
- `votacion_publico`: "Tiempo pausado — votación del público" y la cuenta regresiva de la votación.
- `mostrando_resultado`: resalta la opción correcta, muestra la **explicación corta** y el desenlace en texto (por ejemplo, "Equipo 7 acierta. Equipo 3 pierde una vida"). Si alguien quedó eliminado, lo dice.
- `finalizada`: "¡Ganador: Equipo X!", o "Empate entre Equipo X y Equipo Y", o "Partida finalizada".
- **No muestra el marcador general ni las notas.**

### 5.3 Pantalla de equipo (`#/equipo`)
Siempre visible, en una esquina pequeña: nombre del equipo, vidas (corazones) y **nota** (por ejemplo, "Nota: 2.5").
- **No está en el duelo:** "Aún no es tu turno".
- **Está en el duelo:** la pregunta, 4 botones de opción, el cronómetro y los 3 comodines (los gastados aparecen tachados o deshabilitados). Al tocar una opción se pide confirmación ("¿Confirmar B?") para evitar toques accidentales.
- **Ya respondió y falló:** "Respuesta incorrecta — esperando al rival".
- **El rival falló:** aviso destacado, "¡Tu rival falló! Es tu turno".
- **Llamada activa (equipo que llamó):** "Esperando la respuesta del Equipo Z…", con los botones de opción bloqueados.
- **Resultado del Público (equipo que lo pidió):** barras con el porcentaje por opción.
- **Votando como público:** la pregunta con las 4 opciones y la cuenta regresiva. Después de votar: "Voto registrado".
- **Ayudando como amigo:** "Estás ayudando al Equipo X", con las opciones y el cronómetro.
- **Resultado del duelo:** si estuvo involucrado, "¡Correcto! +0.5" o "Incorrecto — pierdes una vida". Si votó, "Tu voto fue correcto: +0.5".
- **Eliminado:** "Fuiste eliminado. Aún puedes ganar décimas votando como público o ayudando como amigo". Sigue viendo su nota.
- **Partida finalizada:** su nota final.

### 5.4 Panel de administración (`#/admin`, solo Equipo 10)
- Estado actual, nivel actual y número de duelo.
- Botones que se habilitan según el estado: **Siguiente duelo**, **Lanzar pregunta**, **Finalizar partida**.
- Tabla de los 9 equipos: vidas, nota, aciertos, comodines restantes, conectado o desconectado (latido cada 10 s) y el botón **Liberar sesión**.
- **Ajuste manual** de vidas y nota por equipo, para corregir errores en vivo. Cada ajuste queda registrado en el historial.
- **Cargar preguntas:** selector de archivo `.json`. Valida el archivo (sección 9), muestra cuántas preguntas cargó por nivel y área, y avisa de errores por pregunta.
- Contador de preguntas disponibles por nivel.
- **Exportar notas (CSV)** y **Exportar historial (CSV)**. Funcionan en cualquier momento, también después de finalizar.
- **Nueva partida:** exige escribir `REINICIAR`. **Antes de reiniciar guarda automáticamente** una copia de las notas en `resultados_guardados`. Las preguntas no se borran; solo se marcan como no usadas.
- Un enlace para abrir `#/pantalla` en otra ventana, para proyectarla.

## 6. Modelo de datos (Supabase / Postgres)

```
equipos
  id              int PK (1..9)
  nombre          text            -- "Equipo 1"
  clave_hash      text            -- crypt() con pgcrypto
  vidas           int  default 3
  nota            numeric(2,1) default 1.0
  aciertos        int  default 0
  usado_5050      bool default false
  usado_publico   bool default false
  usado_llamada   bool default false
  ultimo_latido   timestamptz

administrador
  id              int PK (=1)
  clave_hash      text

sesiones
  token           uuid PK
  rol             text            -- 'equipo' | 'admin'
  equipo_id       int null
  creada          timestamptz

preguntas                         -- SIN select para anon
  id              text PK         -- "ALC-001"
  nivel           int (1..3)
  area            text
  enunciado       text
  opciones        jsonb           -- {"A":"..","B":"..","C":"..","D":".."}
  correcta        char(1)
  explicacion     text
  usada_en        timestamptz null

partida                           -- una sola fila; ÚNICA tabla con Realtime
  id              int PK (=1)
  estado          text
  nivel_actual    int
  duelo_actual    int null
  version         bigint          -- se incrementa en CADA cambio del juego
  ganador         int null
  empate_entre    int[] null

duelos
  id              serial PK
  numero          int
  equipo_a        int
  equipo_b        int
  pregunta_id     text
  fin_respuesta   timestamptz null
  segundos_en_pausa int null      -- segundos restantes guardados al pausar
  equipo_que_fallo int null
  equipo_que_acerto int null
  resuelto        bool default false
  desenlace       text null       -- texto que se muestra en pantalla

respuestas
  duelo_id, equipo_id, opcion, es_correcta, momento, respondida_por (amigo, si aplica)

usos_comodin
  duelo_id, equipo_id, tipo ('5050'|'publico'|'llamada'),
  opciones_quitadas text[] null, equipo_amigo int null,
  fin_votacion timestamptz null, estado text ('activo'|'cerrado')

votos_publico
  duelo_id, uso_comodin_id, equipo_votante, opcion, momento
  UNIQUE (uso_comodin_id, equipo_votante)

historial
  id, momento, tipo, detalle jsonb   -- cada evento: duelo, respuesta, comodín, ajuste manual, etc.

resultados_guardados
  id, guardado_en, motivo ('finalizada'|'antes_de_reiniciar'|'manual'), datos jsonb
```

**RLS:** activado en todas las tablas. `anon` solo puede hacer `SELECT` sobre `partida`, que no contiene secretos. Todo lo demás pasa por funciones RPC `SECURITY DEFINER` que validan el token.

## 7. Sincronización en tiempo real

- Los clientes solo se suscriben a cambios en la fila `partida` (Supabase Realtime, `postgres_changes`).
- Cada función que cambia algo incrementa `partida.version`.
- Cuando cambia `version`, cada cliente vuelve a pedir **su** estado por RPC:
  - equipo → `estado_equipo(token)`, que devuelve su información privada (opciones quitadas por el 50:50, resultado del público, si es amigo o votante, etc.)
  - pantalla → `estado_pantalla()`
  - admin → `estado_admin(token)`
- Como respaldo, cada cliente también consulta su estado cada 3 segundos, por si Realtime pierde un evento.
- **Cronómetro:** el servidor envía `fin_respuesta` (o `fin_votacion`) como marca de tiempo absoluta. El cliente calcula la diferencia entre su reloj y el del servidor con `hora_servidor()` al conectarse, y cada 30 s después. La cuenta regresiva se dibuja localmente.
- **Vencimiento del tiempo:** Postgres no ejecuta nada por su cuenta a cada segundo. Por eso, la pantalla general, el panel de administración y los equipos del duelo llaman a `verificar_tiempos()` cuando su cuenta local llega a 0, y además cada 2 s mientras haya un cronómetro activo. La función es **idempotente**: solo actúa si `now()` ya superó el límite y el duelo no se ha resuelto.

## 8. Funciones RPC

Todas validan el token y el estado, y fallan con un mensaje claro en español si la acción no está permitida.

| Función | Quién la llama | Qué hace |
|---|---|---|
| `iniciar_sesion(clave)` | todos | Devuelve `{token, rol, equipo_id}`. Rechaza si el equipo ya tiene una sesión activa |
| `latido(token)` | equipos | Actualiza `ultimo_latido` |
| `hora_servidor()` | todos | `now()` |
| `estado_equipo(token)` | equipo | Su vista completa, sin `correcta` antes de resolver |
| `estado_pantalla()` | pantalla | Vista pública |
| `estado_admin(token)` | admin | Todo, incluida la respuesta correcta del duelo actual (el moderador puede verla) |
| `responder(token, opcion)` | equipo en duelo o amigo | Registra la respuesta con bloqueo de fila y resuelve si corresponde |
| `usar_5050(token)` | equipo en duelo | Elige 2 opciones incorrectas al azar y las guarda |
| `usar_publico(token)` | equipo en duelo | Pausa el duelo y abre una votación de 60 s |
| `votar_publico(token, opcion)` | votante | Registra el voto. Si ya votaron todos, cierra la votación |
| `usar_llamada(token, equipo_amigo)` | equipo en duelo | Valida al amigo, suma 20 s y activa la llamada |
| `verificar_tiempos()` | todos | Cierra votaciones vencidas y resuelve duelos vencidos |
| `admin_siguiente_duelo(token)` | admin | Sorteo y elección de pregunta |
| `admin_lanzar_pregunta(token)` | admin | `fin_respuesta = now() + 60 s` |
| `admin_finalizar(token)` | admin | Finaliza y guarda en `resultados_guardados` |
| `admin_nueva_partida(token, confirmacion)` | admin | Exige `'REINICIAR'`, guarda y luego reinicia |
| `admin_cargar_preguntas(token, datos jsonb)` | admin | Valida e inserta o actualiza las preguntas |
| `admin_ajustar_equipo(token, equipo, vidas, nota)` | admin | Corrección manual, registrada en el historial |
| `admin_liberar_sesion(token, equipo)` | admin | Borra las sesiones de ese equipo |
| `admin_exportar(token)` | admin | Filas para generar los CSV |

**Resolución (función interna `resolver_duelo`):** aplica la tabla 3.4, suma las décimas de acierto, de llamada y de público (con tope de 5.0), registra en el historial, recalcula el nivel (3.7), revisa el fin de partida (3.6) y cambia el estado a `mostrando_resultado` o `finalizada`. Todo ocurre en una sola transacción.

## 9. Formato del banco de preguntas (JSON)

Archivo `preguntas/preguntas.json`. **Está en `.gitignore`**: nunca se sube al repositorio ni a GitHub Pages, porque contiene las respuestas. Se carga desde el panel de administración.

```json
{
  "preguntas": [
    {
      "id": "ALC-001",
      "nivel": 1,
      "area": "Alcance",
      "enunciado": "¿Qué documento descompone jerárquicamente el trabajo total del proyecto en entregables?",
      "opciones": {
        "A": "Acta de constitución",
        "B": "Estructura de Desglose del Trabajo (EDT)",
        "C": "Registro de riesgos",
        "D": "Matriz RACI"
      },
      "correcta": "B",
      "explicacion": "La EDT (WBS) divide el alcance en paquetes de trabajo más pequeños y manejables."
    }
  ]
}
```

**Reglas de validación al cargar:**
- `id`: texto único. Sugerencia de prefijos: `INT` Integración, `ALC` Alcance, `REC` Recursos, `COM` Comunicaciones, `RIE` Riesgos, `ADQ` Adquisiciones, `INTE` Interesados.
- `nivel`: 1, 2 o 3.
- `area`: una de *Integración, Alcance, Recursos, Comunicaciones, Riesgos, Adquisiciones, Interesados* (PMBOK 6ª edición).
- `opciones`: exactamente las claves A, B, C y D, sin textos vacíos.
- `correcta`: A, B, C o D.
- `explicacion`: obligatoria, de máximo unos 200 caracteres (se lee en el proyector).
- Si un `id` ya existe, se actualiza la pregunta.

**Cantidad recomendada:** mínimo 20 preguntas de nivel 1, 15 de nivel 2 y 10 de nivel 3 (unas 45). Lo ideal es unas 60. En una hora caben aproximadamente 25 a 30 duelos.

Incluir en el repositorio `preguntas/preguntas.ejemplo.json` con 3 preguntas de ejemplo, una por nivel, para hacer pruebas.

## 10. Claves

- 9 claves de equipo y 1 de administrador. **No van en el código ni en el repositorio.**
- Incluir `supabase/claves.ejemplo.sql` con marcadores de posición, así:
  ```sql
  update equipos set clave_hash = crypt('CLAVE_EQUIPO_1', gen_salt('bf')) where id = 1;
  -- ... hasta 9
  update administrador set clave_hash = crypt('CLAVE_ADMIN', gen_salt('bf')) where id = 1;
  ```
- El usuario copia el archivo como `supabase/claves.sql` (en `.gitignore`), pone las claves reales y lo ejecuta en el editor SQL de Supabase.
- La comparación de claves no distingue mayúsculas de minúsculas y elimina espacios al inicio y al final.

## 11. Estructura del repositorio

```
/
├─ index.html
├─ package.json
├─ vite.config.js            (base: '/<nombre-del-repo>/')
├─ .gitignore                (incluye preguntas/preguntas.json y supabase/claves.sql)
├─ .env.ejemplo              (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY)
├─ README.md                 (instalación paso a paso, en español)
├─ supabase/
│  ├─ esquema.sql            (tablas, RLS, funciones; se puede ejecutar de una vez)
│  └─ claves.ejemplo.sql
├─ preguntas/
│  └─ preguntas.ejemplo.json
├─ src/
│  ├─ main.jsx
│  ├─ conexion.js            (cliente Supabase, sesión, suscripción Realtime)
│  ├─ reloj.js               (diferencia con el servidor y cuenta regresiva)
│  ├─ vistas/
│  │  ├─ Ingreso.jsx
│  │  ├─ PantallaGeneral.jsx
│  │  ├─ VistaEquipo.jsx
│  │  └─ PanelAdmin.jsx
│  ├─ componentes/           (Cronometro, Opciones, Comodines, BarrasPublico, Vidas, etc.)
│  └─ estilos.css
└─ .github/workflows/desplegar.yml
```

## 12. Despliegue

> Esto **no** lo hace Claude Code. Lo hace el usuario después de revisar que todo funciona en local (sección 15). Claude Code solo deja los archivos listos y el README explicado.

1. Crear un proyecto en Supabase (plan gratuito) y ejecutar `supabase/esquema.sql` y luego `supabase/claves.sql`.
2. Activar Realtime solo para la tabla `partida`.
3. En GitHub: crear los secretos `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`, y activar Pages con origen en GitHub Actions.
4. Cada `push` a `main` construye y publica.
5. **Importante:** Supabase pausa los proyectos gratuitos después de 7 días sin actividad. Hay que entrar al panel de Supabase **el día anterior a la presentación** para confirmar que está activo.

El README debe explicar todo esto paso a paso, con un lenguaje claro para alguien que no lo ha hecho antes.

## 13. Diseño visual

- Estética de concurso de televisión: fondo azul oscuro o morado profundo, acentos dorados, opciones en forma de cápsula y transiciones suaves.
- **Estilo propio:** sin logo, sin nombre, sin música ni ningún elemento de marca del programa original. Nombre del juego: **"Desafío PMBOK"**, subtítulo **"Gestión de Proyectos según PMBOK® 6ª edición"**, con las 7 áreas debajo y el pie "Presentado por el Equipo 10 — Gestión de Proyectos según PMBOK (demás gestiones)".
- La pantalla general debe verse bien proyectada a 1920×1080. Las pantallas de equipo deben funcionar en celular (en vertical) y en portátil.
- Colores claros para el resultado: verde para correcto y rojo para incorrecto, siempre acompañados de texto (no solo color).
- Sin sonido en esta versión.

## 14. Pruebas de aceptación

Antes de dar el trabajo por terminado, comprobar con varias pestañas abiertas (una pantalla, un admin y al menos 4 equipos):

1. Ingreso con clave correcta e incorrecta. Un segundo ingreso con la misma clave se rechaza. "Liberar sesión" permite entrar de nuevo.
2. Al recargar la pestaña de un equipo a mitad de un duelo, vuelve al mismo estado.
3. Los 5 casos de la tabla 3.4 producen exactamente las vidas y notas esperadas.
4. Si dos equipos aciertan casi al mismo tiempo, solo gana uno (el primero según el servidor).
5. El 50:50 solo cambia la pantalla de quien lo usó. La pantalla general y el rival no cambian.
6. Público: el cronómetro se pausa y se reanuda con el tiempo correcto, votan los equipos eliminados, solo quien lo pidió ve los porcentajes y los votantes que acertaron suman 0.5.
7. Llamada: suma 20 s, el amigo eliminado puede responder, si acierta ambos suman 0.5, y si falla hay rebote.
8. Usar los 3 comodines en la misma pregunta funciona. Después quedan deshabilitados por el resto de la partida.
9. La nota nunca supera 5.0 y las vidas nunca bajan de 0.
10. El nivel sube a 2 cuando todos tienen 2.0 o más, y a 3 cuando todos tienen 3.0 o más.
11. Ganador único, empate (los dos últimos caen a la vez) y finalización manual.
12. El CSV de notas abre correctamente en Excel, con tildes y columnas separadas: `equipo;nota;vidas;aciertos;estado`.
13. "Nueva partida" sin escribir `REINICIAR` no hace nada. Con `REINICIAR`, guarda las notas antes de borrarlas.
14. En las herramientas de desarrollador (pestaña Red), ninguna respuesta del servidor contiene el campo `correcta` antes de que el duelo se resuelva, salvo en el panel de administración.

## 15. Trabajo autónomo: correr y probar TODO en local antes de subir

El usuario va a dejar a Claude Code trabajando solo, sin supervisión. Reglas:

### 15.1 Comportamiento
- **No hagas preguntas ni te quedes esperando confirmación.** Si algo no está definido en este documento, toma la decisión más razonable, anótala en `DECISIONES.md` (qué decidiste y por qué) y sigue adelante.
- **No hagas `git push`, no crees repositorios remotos y no despliegues en GitHub Pages ni en un Supabase en la nube.** Todo queda en local. Sí haz commits locales frecuentes, con mensajes claros en español, para que el usuario pueda revisar el avance.
- No borres archivos fuera de la carpeta del proyecto ni toques configuraciones globales del sistema, salvo instalar las dependencias necesarias.
- Si te bloqueas de verdad (por ejemplo, Docker no se puede instalar), no te detengas: avanza en todo lo que no dependa de ese bloqueo y documenta el problema en `INFORME_PRUEBAS.md`.

### 15.2 Entorno local
- Usa **Supabase local** con el CLI de Supabase (`supabase init` y `supabase start`), que necesita Docker.
  - Primero verifica si Docker está instalado y corriendo. Si no está, intenta instalarlo o arrancarlo.
  - El esquema debe vivir como migración en `supabase/migrations/`, de modo que `supabase db reset` deje la base lista desde cero.
  - Agrega `supabase/seed.sql` **solo para local**, con claves de prueba (`EQUIPO1`…`EQUIPO9`, `ADMIN`) y las preguntas de `preguntas.ejemplo.json` multiplicadas hasta tener unas 30. Las claves reales nunca van ahí.
- Frontend con `npm run dev` y `.env.local` apuntando al Supabase local.
- **Si no es posible tener Docker**, plan B: implementa y prueba toda la lógica que se pueda (unitarias del frontend, validador del JSON, construcción con `npm run build`) y deja en `INFORME_PRUEBAS.md` exactamente qué falta probar contra una base de datos real y cómo hacerlo.

### 15.3 Tiempos configurables para pruebas
Los tiempos (60 s de respuesta, 60 s de votación y +20 s de la llamada) se guardan en la fila `partida` (`segundos_respuesta`, `segundos_votacion`, `segundos_llamada`), con esos valores por defecto. Las pruebas automáticas pueden bajarlos, por ejemplo a 3, 3 y 2, para no esperar minutos. **El valor de producción debe quedar en 60 / 60 / 20.**

### 15.4 Pruebas automáticas obligatorias
1. **Pruebas de la lógica del servidor**: un script en Node (`pruebas/servidor.test.js`, con Vitest) que llama las RPC del Supabase local simulando varios equipos. Debe cubrir **cada punto de la sección 14**, incluyendo:
   - los 5 casos de la tabla 3.4;
   - la carrera de dos respuestas "al mismo tiempo" (lanzadas con `Promise.all`), que debe terminar con un solo ganador;
   - la pausa y reanudación del público;
   - la llamada a un amigo eliminado;
   - el tope de 5.0, el escalado de nivel, el empate y el ganador;
   - que `correcta` no aparezca en `estado_equipo` ni en `estado_pantalla` antes de resolver;
   - una **partida completa simulada** de principio a fin con 9 equipos que responden al azar, verificando al final que las notas y vidas cuadran con el historial.
2. **Pruebas de punta a punta**: con Playwright, varios contextos de navegador a la vez (pantalla general, admin y al menos 3 equipos). Deben cubrir el flujo de un duelo completo, el 50:50 visible solo para quien lo usó, el público, la recarga de página a mitad de un duelo y la descarga del CSV. Guarda capturas de pantalla de cada vista en `pruebas/capturas/`.
3. `npm run build` debe terminar sin errores ni advertencias relevantes.
4. Un solo comando, `npm run probar-todo`, debe correr todo lo anterior.

**Repite el ciclo construir → probar → corregir hasta que todas las pruebas pasen.** No marques nada como terminado con pruebas fallando, y no desactives ni debilites una prueba para que pase.

### 15.5 Al terminar, deja escrito
- `INFORME_PRUEBAS.md`, con:
  - qué se probó y el resultado;
  - el número de pruebas que pasan y las que fallan (si alguna falla, por qué);
  - las capturas generadas;
  - los problemas conocidos;
  - los pasos exactos para que el usuario lo vea funcionando en local con un comando.
- `DECISIONES.md`, con todo lo que decidiste por tu cuenta.
- En el README, la sección **"Cómo subirlo a producción"** (sección 12), para que el usuario la siga cuando revise todo.

## 16. Fuera de alcance (no construir)

- Marcador general visible para todos.
- Sonido y música.
- Registro de integrantes por equipo (la nota es por equipo).
- Edición de preguntas dentro de la app (se editan en el JSON).

## 17. Modo mesa (cambio de alcance del 30 de noviembre de 2026)

La dinámica de la clase cambió: en vez de duelos entre los 9 equipos, cada persona pasa por una mesa
cuando quiere, escanea un QR y juega **sola** desde su celular. El modo duelos **no se borra**: queda
en su propia pestaña del panel. El modo mesa tiene prioridad.

**Ruta pública:** `#/mesa` (sin clave; es la URL del QR).

**Registro:** "Nombre completo" (obligatorio, mínimo 3 letras) y "Equipo de trabajo" (Equipo 1 a Equipo 10).

**Partida:**
- 6 preguntas al azar, sin repetir dentro de la partida: las 5 primeras de nivel 1 y la sexta de nivel 2.
- 60 segundos por pregunta. El tiempo lo valida el servidor con `inicio_pregunta`; si se acaba, cuenta como error.
- 3 vidas. Cada error o tiempo agotado quita una. Con 0 vidas la partida termina.
- Nota: empieza en 2.0 y suma 0.5 por acierto, máximo 5.0 (6 aciertos = 5.0).
- Después de cada respuesta: si acertó, la opción correcta, la explicación y el botón "Siguiente".
- Comodines, una vez por partida cada uno: **50:50** (quita 2 incorrectas) y **Cambiar pregunta**
  (otra del mismo nivel, sin perder vida y con el reloj desde cero).
- Pantalla final: "¡Terminaste! Tu nota: X.X", aciertos, vidas restantes y "Jugar otra vez".
- Intentos ilimitados; se guardan todos. Si recargan la página, continúan donde iban (el id de la
  partida queda en `localStorage`).
- No usa Realtime: cada celular solo habla con su propia partida.

**Servidor** ([supabase/migrations/20261130000000_modo_mesa.sql](supabase/migrations/20261130000000_modo_mesa.sql)):
- Tabla `partidas_mesa` (id uuid, nombre, nombre_normalizado, equipo, vidas, nota, aciertos,
  preguntas_respondidas, usado_5050, usado_cambio, preguntas_usadas, pregunta_actual,
  inicio_pregunta, estado, creada, terminada, y además segundos_pregunta, opciones_quitadas y
  ultima_respuesta). `anon` no la puede leer: todo pasa por funciones `SECURITY DEFINER`.
- RPC del jugador (sin token): `mesa_iniciar(nombre, equipo)`, `mesa_estado(id)`,
  `mesa_responder(id, opcion)` (opción `null` = se acabó el tiempo), `mesa_siguiente(id)`,
  `mesa_usar_5050(id)`, `mesa_cambiar_pregunta(id)`. La respuesta correcta solo llega después de responder.
- RPC del administrador (con token): `admin_mesa_listar`, `admin_mesa_exportar`,
  `admin_mesa_configurar_tiempo` (solo pruebas) y `admin_mesa_borrar_todo` (exige escribir `BORRAR`).
- Reutiliza la tabla `preguntas`. No toca `usada_en` (eso es del modo duelos).

**Panel de administración, pestaña "Modo mesa"** (es la que abre por defecto):
- Tabla que se refresca cada 5 s: nombre, equipo, nota, aciertos, estado y hora.
- Contadores: personas distintas, partidas totales y nota promedio (de las partidas terminadas).
- **Descargar notas para el profesor**: CSV (BOM UTF-8, separador `;`) con `equipo;nombre;mejor_nota;intentos`,
  una fila por persona (agrupa por `nombre_normalizado` + equipo), ordenado por equipo y nombre.
- **Descargar todos los intentos**: CSV con cada partida.
- Carga de `preguntas.json` y borrado de los ensayos.
- Botón **Ver QR**: abre `#/qr` en una pestaña nueva.
- Botón **Borrar** en cada fila, con confirmación en la misma fila ("¿Borrar a <nombre>? Sí / No"). Usa `mesa_borrar_partida(token, id)` ([migración propia](supabase/migrations/20261130130000_mesa_borrar_partida.sql)), que exige sesión de administrador.

**Página del QR (`#/qr`, pública):** solo "Desafío PMBOK", el subtítulo, el QR grande sobre un recuadro blanco (zona de silencio), "Escanea con tu celular para jugar" y el pie del Equipo 10. El QR se genera en el navegador con `qrcode` y apunta a `origin + pathname + '#/mesa'`, así sirve en local y publicado.

**Banco de preguntas para el modo mesa:** unas 60 (40 de nivel 1, 15 de nivel 2 y 5 de nivel 3).
