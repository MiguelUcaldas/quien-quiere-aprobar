# Desafío PMBOK — Gestión de Proyectos según PMBOK® 6ª edición

Juego de preguntas en tiempo real para la exposición del **Equipo 10 — Gestión de Proyectos según PMBOK**.
Tiene dos modos:

- **Modo mesa** (el que se usa en la clase): cada persona escanea un QR, se registra con su nombre y su equipo y juega **sola** desde su celular: 6 preguntas, 3 vidas, nota de 2.0 a 5.0. Intentos ilimitados; al profesor se le entrega la mejor nota de cada persona.
- **Modo duelos** (el original): nueve equipos compiten en duelos y el Equipo 10 modera.

- **Modo mesa** (`#/mesa`): la página que abre el QR, pensada para celular en vertical. No pide clave.
- **Página del QR** (`#/qr`): solo la marca y el QR grande que lleva a `#/mesa`, para dejarla abierta en un portátil (F11). Se abre con el botón **Ver QR** del panel.

- **Pantalla general** (`#/pantalla`): se proyecta en el salón. Muestra el duelo, la pregunta, el cronómetro y el resultado.
- **Pantalla de equipo** (`#/equipo`): una por equipo, en celular o portátil. Opciones, comodines, vidas y nota.
- **Panel de administración** (`#/admin`): pestaña **Modo mesa** (partidas en vivo, contadores y CSV para el profesor) y pestaña **Modo duelos** (controla la partida, ajusta notas y exporta). En las dos se pueden cargar las preguntas.

Las reglas completas están en [ESPECIFICACION.md](ESPECIFICACION.md). Las decisiones que no estaban en la especificación están en [DECISIONES.md](DECISIONES.md) y el resultado de las pruebas en [INFORME_PRUEBAS.md](INFORME_PRUEBAS.md).

## Cómo está hecho

| Pieza | Herramienta |
|---|---|
| Frontend | Vite + React (JavaScript) con `HashRouter` |
| Backend | Supabase: Postgres + Realtime + funciones RPC |
| Despliegue | GitHub Pages con GitHub Actions |

Toda la lógica del juego está en [supabase/esquema.sql](supabase/esquema.sql), en funciones de Postgres. El navegador solo muestra el estado y envía intenciones (responder, usar un comodín, votar). La respuesta correcta nunca llega al navegador de un equipo antes de que el duelo se resuelva.

```
supabase/esquema.sql          tablas, permisos y funciones (es el archivo que se edita)
supabase/migrations/          20261122000000_esquema.sql: copia de esquema.sql (npm run sincronizar-esquema)
                              20261130000000_modo_mesa.sql: modo mesa (se edita directamente)
supabase/seed.sql             SOLO local: claves de prueba y 30 preguntas de ejemplo
supabase/claves.ejemplo.sql   plantilla para poner las claves reales
preguntas/preguntas.ejemplo.json  3 preguntas de ejemplo (formato del banco)
src/                          vistas y componentes de React
pruebas/                      pruebas unitarias, del servidor y de punta a punta
```

---

## Verlo funcionando en local (Windows)

Necesitas: **Node.js 20 o superior**, **WSL con Ubuntu**, y dentro de WSL **Docker** y el **CLI de Supabase**.

### 1. Instalar Docker y el CLI de Supabase dentro de WSL (solo la primera vez)

Abre una terminal de Ubuntu (WSL) y ejecuta:

```bash
sudo apt-get update
sudo apt-get install -y docker.io
sudo usermod -aG docker $USER
sudo systemctl enable --now docker

curl -sSL -o /tmp/sb.tgz https://github.com/supabase/cli/releases/download/v2.62.10/supabase_linux_amd64.tar.gz
tar xzf /tmp/sb.tgz -C /tmp supabase && sudo mv /tmp/supabase /usr/local/bin/
supabase --version
```

Cierra y vuelve a abrir la terminal de WSL para que el grupo `docker` tenga efecto.

### 2. Instalar dependencias del proyecto (solo la primera vez)

En PowerShell, dentro de la carpeta del proyecto:

```powershell
npm install
npx playwright install chromium
```

### 3. Levantar todo con un comando

```powershell
npm run local
```

Esto arranca Supabase local dentro de WSL (la primera vez descarga las imágenes y tarda varios minutos), crea `.env.local` si no existe y abre el servidor de desarrollo. Luego entra a:

- Ingreso: <http://localhost:5173/quien-quiere-aprobar/>
- Pantalla general: <http://localhost:5173/quien-quiere-aprobar/#/pantalla>

Claves de prueba (solo local): `EQUIPO1` … `EQUIPO9` y `ADMIN`.

Para probar con varios equipos en el mismo computador usa ventanas de incógnito o perfiles distintos del navegador: cada pestaña normal comparte la sesión guardada.

### 4. Reiniciar la base local desde cero

```powershell
npm run reiniciar-base
```

### 5. Correr todas las pruebas

Con Supabase local encendido:

```powershell
npm run probar-todo
```

Corre las pruebas unitarias, las del servidor, la construcción y las de punta a punta. Las capturas quedan en `pruebas/capturas/`.

---

## Cargar las preguntas reales

El banco real va en `preguntas/preguntas.json`. **Ese archivo está en `.gitignore`** porque tiene las respuestas: nunca se sube a GitHub. Se carga desde el panel de administración con el botón **Cargar preguntas (.json)**.

Formato (igual a [preguntas/preguntas.ejemplo.json](preguntas/preguntas.ejemplo.json)):

```json
{
  "preguntas": [
    {
      "id": "ALC-001",
      "nivel": 1,
      "area": "Alcance",
      "enunciado": "¿Qué documento descompone jerárquicamente el trabajo total del proyecto en entregables?",
      "opciones": { "A": "Acta de constitución", "B": "Estructura de Desglose del Trabajo (EDT)", "C": "Registro de riesgos", "D": "Matriz RACI" },
      "correcta": "B",
      "explicacion": "La EDT (WBS) divide el alcance en paquetes de trabajo más pequeños y manejables."
    }
  ]
}
```

- `nivel`: 1, 2 o 3 (número, no texto).
- `area`: Integración, Alcance, Recursos, Comunicaciones, Riesgos, Adquisiciones o Interesados.
- `opciones`: exactamente A, B, C y D.
- `explicacion`: obligatoria y corta (unos 200 caracteres; el máximo aceptado es 250).
- Si un `id` ya existe, la pregunta se actualiza.
- Recomendado: al menos 20 de nivel 1, 15 de nivel 2 y 10 de nivel 3 (lo ideal, unas 60).

Las preguntas con errores no se cargan y el panel dice cuál falló y por qué.

---

## Cómo subirlo a producción

> Hazlo solo después de revisar que todo funciona en local.

### Paso 1. Crear el proyecto en Supabase

1. Entra a <https://supabase.com>, crea una cuenta y luego **New project** (plan gratuito). Guarda la contraseña de la base de datos.
2. Cuando el proyecto esté listo, ve a **SQL Editor** → **New query**.
3. Copia todo el contenido de [supabase/esquema.sql](supabase/esquema.sql), pégalo y pulsa **Run**. Debe terminar sin errores.
4. Abre otra **New query**, copia todo [supabase/migrations/20261130000000_modo_mesa.sql](supabase/migrations/20261130000000_modo_mesa.sql) y pulsa **Run** (modo mesa).
5. Abre otra **New query**, copia todo [supabase/migrations/20261130130000_mesa_borrar_partida.sql](supabase/migrations/20261130130000_mesa_borrar_partida.sql) y pulsa **Run** (botón "Borrar" de cada partida). Siempre en este orden: `esquema.sql`, luego las migraciones por fecha.

### Paso 2. Poner las claves reales

1. En tu computador, copia `supabase/claves.ejemplo.sql` como `supabase/claves.sql` (este archivo **no** se sube a GitHub).
2. Cambia cada `CLAVE_EQUIPO_1` … `CLAVE_EQUIPO_9` y `CLAVE_ADMIN` por las claves reales. Deja las comillas.
3. En el **SQL Editor** de Supabase, pega el contenido de `claves.sql` y pulsa **Run**.

Las claves no distinguen mayúsculas de minúsculas y se ignoran los espacios al inicio y al final.

### Paso 3. Revisar Realtime

En Supabase ve a **Database** → **Publications** → `supabase_realtime` y confirma que **solo** la tabla `partida` está activada (el esquema ya la activa). Si no aparece, actívala ahí.

### Paso 4. Copiar la URL y la clave pública

En **Project Settings** → **API** (o **API Keys**) copia:

- **Project URL** (algo como `https://abcdxyz.supabase.co`).
- La clave **anon** / **publishable** (es pública, está bien que vaya en el navegador). **Nunca** uses la `service_role` / `secret`.

### Paso 5. Crear el repositorio en GitHub

1. Crea un repositorio nuevo en GitHub. Si no se llama `quien-quiere-aprobar`, cambia la línea `base` de [vite.config.js](vite.config.js) por `'/<nombre-de-tu-repo>/'`.
2. En el repositorio: **Settings** → **Secrets and variables** → **Actions** → **New repository secret**. Crea dos:
   - `VITE_SUPABASE_URL` con la Project URL.
   - `VITE_SUPABASE_ANON_KEY` con la clave anon/publishable.
3. **Settings** → **Pages** → en **Source** elige **GitHub Actions**.

### Paso 6. Subir el código

```powershell
git remote add origin https://github.com/<tu-usuario>/<tu-repo>.git
git push -u origin main
```

Cada `push` a `main` construye y publica la página con [.github/workflows/desplegar.yml](.github/workflows/desplegar.yml). Revisa la pestaña **Actions**: cuando termine en verde, la página queda en `https://<tu-usuario>.github.io/<tu-repo>/`.

Antes de subir, confirma con `git status` que **no** aparecen `preguntas/preguntas.json`, `supabase/claves.sql` ni `.env.local`.

### Paso 7. Preparar la clase

1. Entra a la página con la clave del administrador y carga `preguntas/preguntas.json`.
2. Revisa en **Tiempos** que diga 60 / 60 / 20.
3. Abre la pantalla general en el computador del proyector (botón **Abrir pantalla general**).
4. Escribe las claves de los equipos en el tablero. Si un equipo cambia de dispositivo, usa **Liberar sesión** en su fila.

### Paso 8. Preparar el modo mesa (QR)

1. Entra como administrador: el panel abre en la pestaña **Modo mesa**. Revisa que diga "60 s por pregunta" y que haya preguntas cargadas.
2. Abre **Ver QR** en el portátil de la mesa y ponlo en pantalla completa (F11). Si prefieres un QR impreso, genéralo con la URL pública:

   ```powershell
   npm run generar-qr -- https://<tu-usuario>.github.io/<tu-repo>/#/mesa
   ```

   Queda `qr-mesa.png` (1600 px) para imprimir y poner en la mesa.
3. Si hiciste ensayos, descarga los CSV y luego usa **Borrar todas** (escribe `BORRAR`).
4. Al final de la clase: **Descargar notas para el profesor** (una fila por persona con su mejor nota) y **Descargar todos los intentos**.

### Importante: Supabase pausa los proyectos gratuitos

Supabase pausa los proyectos gratuitos después de **7 días sin actividad**. **El día anterior a la presentación** entra al panel de Supabase y confirma que el proyecto está activo (si dice *Paused*, pulsa **Restore**). Abre también la página y entra como administrador para asegurarte de que todo responde.

---

## Durante la partida (panel de administración)

1. **Siguiente duelo**: sortea 2 equipos vivos y una pregunta del nivel actual.
2. **Lanzar pregunta**: arrancan los 60 segundos.
3. Cuando aparezca el resultado, vuelve a **Siguiente duelo**.
4. **Finalizar partida**: en cualquier momento (por ejemplo, si se acaba la hora). Guarda una copia de las notas.
5. **Exportar notas (CSV)** abre bien en Excel (separado por `;`, con tildes).
6. **Nueva partida**: escribe `REINICIAR`. Antes de borrar se guarda una copia de las notas, que puedes descargar en **Copias de notas guardadas**.
7. **Ajustar**: corrige vidas o nota de un equipo; queda registrado en el historial.
