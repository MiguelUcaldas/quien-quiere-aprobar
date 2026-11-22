import { useEffect, useRef, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { borrarSesion, esSesionInvalida, leerSesion, llamar, usarEstado } from '../conexion.js'
import { usarReloj, usarVerificadorTiempos } from '../reloj.js'
import { csvHistorial, csvNotas, descargarArchivo } from '../csv.js'
import { validarArchivoPreguntas } from '../validarPreguntas.js'
import Aviso from '../componentes/Aviso.jsx'
import Cronometro from '../componentes/Cronometro.jsx'
import Opciones from '../componentes/Opciones.jsx'
import Vidas from '../componentes/Vidas.jsx'

const NOMBRES_ESTADO = {
  sin_iniciar: 'Sin iniciar',
  presentando_duelo: 'Presentando duelo',
  respondiendo: 'Respondiendo',
  votacion_publico: 'Votación del público',
  mostrando_resultado: 'Mostrando resultado',
  finalizada: 'Finalizada',
}

const NOMBRES_COMODIN = { '5050': '50:50', publico: 'Público', llamada: 'Llamada' }

const NOMBRES_COPIA = {
  finalizada: 'Al finalizar la partida',
  antes_de_reiniciar: 'Antes de reiniciar',
  manual: 'Manual',
}

function fechaArchivo() {
  const d = new Date()
  const dos = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}_${dos(d.getHours())}${dos(d.getMinutes())}`
}

export default function PanelAdmin() {
  usarReloj()
  const sesion = leerSesion()
  const token = sesion && sesion.rol === 'admin' ? sesion.token : null
  const [aviso, setAviso] = useState({ mensaje: '', tipo: 'error' })
  const [salir, setSalir] = useState(false)
  const { estado, error, refrescar } = usarEstado(() => llamar('estado_admin', { p_token: token }))

  useEffect(() => {
    if (esSesionInvalida(error)) {
      borrarSesion()
      setSalir(true)
    }
  }, [error])

  const partida = estado ? estado.partida : null
  const enJuego = partida && (partida.estado === 'respondiendo' || partida.estado === 'votacion_publico')
  const votacionActiva = estado ? estado.comodines.find((c) => c.tipo === 'publico' && c.estado === 'activo') : null
  const fin = partida
    ? partida.estado === 'votacion_publico'
      ? votacionActiva && votacionActiva.fin_votacion
      : estado.duelo && estado.duelo.fin_respuesta
    : null
  usarVerificadorTiempos(Boolean(enJuego), fin, refrescar)

  if (!token || salir) return <Navigate to="/" replace />
  if (!estado) {
    return (
      <main className="panel-admin">
        <p>{error ? error.message : 'Cargando…'}</p>
      </main>
    )
  }

  async function accion(funcion, parametros = {}, mensajeOk = '') {
    setAviso({ mensaje: '', tipo: 'error' })
    try {
      const datos = await llamar(funcion, { p_token: token, ...parametros })
      if (mensajeOk) setAviso({ mensaje: mensajeOk, tipo: 'exito' })
      await refrescar()
      return datos
    } catch (e) {
      setAviso({ mensaje: e.message, tipo: 'error' })
      return null
    }
  }

  function cerrarSesion() {
    borrarSesion()
    setSalir(true)
  }

  async function exportar(tipo) {
    const datos = await accion('admin_exportar')
    if (!datos) return
    if (tipo === 'notas') descargarArchivo(`notas_${fechaArchivo()}.csv`, csvNotas(datos.notas))
    else descargarArchivo(`historial_${fechaArchivo()}.csv`, csvHistorial(datos.historial))
  }

  const { duelo, pregunta } = estado
  const urlPantalla = window.location.href.split('#')[0] + '#/pantalla'

  return (
    <main className="panel-admin">
      <header className="admin-cabecera">
        <h1>Panel del moderador — Equipo 10</h1>
        <div className="admin-acciones-cabecera">
          <a className="boton" href={urlPantalla} target="_blank" rel="noreferrer">
            Abrir pantalla general
          </a>
          <button type="button" className="boton" onClick={cerrarSesion}>
            Salir
          </button>
        </div>
      </header>

      <Aviso mensaje={aviso.mensaje} tipo={aviso.tipo} alCerrar={() => setAviso({ mensaje: '', tipo: 'error' })} />

      <section className="tarjeta admin-estado">
        <div>
          <span className="etiqueta">Estado</span>
          <strong data-prueba="estado-partida">{NOMBRES_ESTADO[partida.estado]}</strong>
        </div>
        <div>
          <span className="etiqueta">Nivel actual</span>
          <strong data-prueba="nivel">{partida.nivel_actual}</strong>
        </div>
        <div>
          <span className="etiqueta">Duelo número</span>
          <strong>{estado.numero_duelos}</strong>
        </div>
        <div className="admin-botones">
          <button
            type="button"
            className="boton primario"
            disabled={!['sin_iniciar', 'mostrando_resultado'].includes(partida.estado)}
            onClick={() => accion('admin_siguiente_duelo')}
          >
            Siguiente duelo
          </button>
          <button
            type="button"
            className="boton primario"
            disabled={partida.estado !== 'presentando_duelo'}
            onClick={() => accion('admin_lanzar_pregunta')}
          >
            Lanzar pregunta
          </button>
          <button
            type="button"
            className="boton peligro"
            disabled={partida.estado === 'finalizada'}
            onClick={() => {
              if (window.confirm('¿Finalizar la partida ahora? Cada equipo queda con la nota que lleva.')) {
                accion('admin_finalizar', {}, 'Partida finalizada. Las notas quedaron guardadas.')
              }
            }}
          >
            Finalizar partida
          </button>
        </div>
      </section>

      {duelo && partida.estado !== 'sin_iniciar' && (
        <section className="tarjeta">
          <h2>
            Duelo {duelo.numero}: Equipo {duelo.equipo_a} VS Equipo {duelo.equipo_b}
          </h2>
          {pregunta && (
            <p className="texto-suave">
              {pregunta.id} · Nivel {pregunta.nivel} · {pregunta.area}
            </p>
          )}
          {partida.estado === 'votacion_publico' ? (
            <Cronometro fin={votacionActiva && votacionActiva.fin_votacion} etiqueta="Votación" />
          ) : (
            !duelo.resuelto && <Cronometro fin={duelo.fin_respuesta} segundosEnPausa={duelo.segundos_en_pausa} />
          )}
          {pregunta && <p className="enunciado chico">{pregunta.enunciado}</p>}
          {pregunta && <Opciones opciones={pregunta.opciones} correcta={pregunta.correcta} />}
          <ul className="lista-eventos">
            {estado.respuestas.map((r) => (
              <li key={r.id}>
                Equipo {r.equipo_id} respondió {r.opcion} ({r.es_correcta ? 'correcta' : 'incorrecta'})
                {r.respondida_por ? ` — respondió el amigo Equipo ${r.respondida_por}` : ''}
              </li>
            ))}
            {estado.comodines.map((c) => (
              <li key={'c' + c.id}>
                Equipo {c.equipo} usó {NOMBRES_COMODIN[c.tipo]}
                {c.tipo === 'llamada' ? ` (amigo: Equipo ${c.equipo_amigo}, ${c.estado})` : ''}
                {c.tipo === 'publico' ? ` (${c.votos} votos, ${c.estado})` : ''}
              </li>
            ))}
          </ul>
          {duelo.desenlace && <p className="desenlace chico">{duelo.desenlace}</p>}
        </section>
      )}

      <section className="tarjeta">
        <h2>Equipos</h2>
        <div className="tabla-contenedor">
          <table className="tabla-equipos">
            <thead>
              <tr>
                <th>Equipo</th>
                <th>Vidas</th>
                <th>Nota</th>
                <th>Aciertos</th>
                <th>Comodines</th>
                <th>Conexión</th>
                <th>Ajuste manual</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {estado.equipos.map((e) => (
                <FilaEquipo key={e.id} equipo={e} accion={accion} />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <CargaPreguntas estado={estado} accion={accion} />

      <section className="tarjeta">
        <h2>Exportar</h2>
        <div className="admin-botones">
          <button type="button" className="boton" onClick={() => exportar('notas')} data-prueba="exportar-notas">
            Exportar notas (CSV)
          </button>
          <button type="button" className="boton" onClick={() => exportar('historial')}>
            Exportar historial (CSV)
          </button>
        </div>
      </section>

      <section className="tarjeta">
        <h2>Copias de notas guardadas</h2>
        {estado.copias.length === 0 ? (
          <p className="texto-suave">Aún no hay copias. Se guardan solas al finalizar y antes de reiniciar.</p>
        ) : (
          <ul className="lista-eventos">
            {estado.copias.map((c) => (
              <li key={c.id}>
                {new Date(c.guardado_en).toLocaleString('es-CO')} — {NOMBRES_COPIA[c.motivo] || c.motivo}{' '}
                <button
                  type="button"
                  className="boton chico"
                  onClick={() =>
                    descargarArchivo(
                      `notas_copia_${c.id}.csv`,
                      csvNotas(
                        c.equipos.map((e) => ({
                          equipo: e.nombre,
                          nota: e.nota,
                          vidas: e.vidas,
                          aciertos: e.aciertos,
                          estado: e.vidas > 0 ? 'Vivo' : 'Eliminado',
                        })),
                      ),
                    )
                  }
                >
                  Descargar CSV
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Tiempos partida={partida} accion={accion} />

      <NuevaPartida accion={accion} />

      <section className="tarjeta">
        <h2>Historial reciente</h2>
        <ul className="lista-eventos historial">
          {estado.historial.map((h) => (
            <li key={h.id}>
              <span className="texto-suave">{new Date(h.momento).toLocaleTimeString('es-CO')}</span> {h.tipo}{' '}
              {h.detalle && h.detalle.desenlace ? `— ${h.detalle.desenlace}` : ''}
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}

function FilaEquipo({ equipo, accion }) {
  const [vidas, setVidas] = useState(String(equipo.vidas))
  const [nota, setNota] = useState(String(equipo.nota))
  const [editando, setEditando] = useState(false)

  const comodines = []
  if (!equipo.usado_5050) comodines.push('50:50')
  if (!equipo.usado_publico) comodines.push('Público')
  if (!equipo.usado_llamada) comodines.push('Llamada')

  function abrirAjuste() {
    setVidas(String(equipo.vidas))
    setNota(String(equipo.nota))
    setEditando(true)
  }

  async function guardar() {
    const ok = await accion(
      'admin_ajustar_equipo',
      { p_equipo: equipo.id, p_vidas: Number(vidas), p_nota: Number(String(nota).replace(',', '.')) },
      `Ajuste guardado para ${equipo.nombre}.`,
    )
    if (ok) setEditando(false)
  }

  return (
    <tr className={equipo.vidas <= 0 ? 'eliminado' : ''} data-equipo={equipo.id}>
      <td>{equipo.nombre}</td>
      <td>
        <Vidas vidas={equipo.vidas} /> {equipo.vidas}
      </td>
      <td>{Number(equipo.nota).toFixed(1)}</td>
      <td>{equipo.aciertos}</td>
      <td>{comodines.length ? comodines.join(', ') : 'Ninguno'}</td>
      <td>
        <span className={equipo.conectado ? 'punto conectado' : 'punto desconectado'} />
        {equipo.conectado ? 'Conectado' : equipo.sesion_activa ? 'Sin señal' : 'Desconectado'}
      </td>
      <td>
        {editando ? (
          <span className="ajuste">
            <input type="number" min="0" max="9" value={vidas} onChange={(e) => setVidas(e.target.value)} aria-label="Vidas" />
            <input type="number" min="0" max="5" step="0.5" value={nota} onChange={(e) => setNota(e.target.value)} aria-label="Nota" />
            <button type="button" className="boton chico primario" onClick={guardar}>
              Guardar
            </button>
            <button type="button" className="boton chico" onClick={() => setEditando(false)}>
              Cancelar
            </button>
          </span>
        ) : (
          <button type="button" className="boton chico" onClick={abrirAjuste}>
            Ajustar
          </button>
        )}
      </td>
      <td>
        <button
          type="button"
          className="boton chico"
          disabled={!equipo.sesion_activa}
          data-liberar={equipo.id}
          onClick={() => accion('admin_liberar_sesion', { p_equipo: equipo.id }, `Sesión de ${equipo.nombre} liberada.`)}
        >
          Liberar sesión
        </button>
      </td>
    </tr>
  )
}

function CargaPreguntas({ estado, accion }) {
  const [informe, setInforme] = useState(null)
  const [errorArchivo, setErrorArchivo] = useState('')
  const entrada = useRef(null)
  const disponibles = estado.preguntas.disponibles
  const total = estado.preguntas.total

  async function alElegirArchivo(evento) {
    const archivo = evento.target.files && evento.target.files[0]
    setInforme(null)
    setErrorArchivo('')
    if (!archivo) return
    const texto = await archivo.text()
    const revision = validarArchivoPreguntas(texto)
    if (!revision.ok) {
      setErrorArchivo(revision.error)
    } else if (revision.validas.length === 0) {
      setErrorArchivo('El archivo no tiene ninguna pregunta válida.')
      setInforme({ cargadas: 0, por_nivel: {}, por_area: {}, errores: revision.errores })
    } else {
      // El servidor vuelve a validar y es quien decide qué se carga
      const resultado = await accion('admin_cargar_preguntas', { p_datos: revision.datos })
      if (resultado) setInforme(resultado)
    }
    if (entrada.current) entrada.current.value = ''
  }

  return (
    <section className="tarjeta">
      <h2>Preguntas</h2>
      <p>
        Disponibles (sin usar) por nivel: Nivel 1: <strong>{disponibles['1']}</strong> de {total['1']} · Nivel 2:{' '}
        <strong>{disponibles['2']}</strong> de {total['2']} · Nivel 3: <strong>{disponibles['3']}</strong> de {total['3']}
      </p>
      <label className="boton">
        Cargar preguntas (.json)
        <input ref={entrada} type="file" accept=".json,application/json" onChange={alElegirArchivo} hidden data-prueba="archivo-preguntas" />
      </label>
      {errorArchivo && <Aviso mensaje={errorArchivo} />}
      {informe && (
        <div className="informe-carga" data-prueba="informe-carga">
          <p>
            Se cargaron <strong>{informe.cargadas}</strong> preguntas.
          </p>
          <p>
            Por nivel:{' '}
            {Object.entries(informe.por_nivel || {})
              .map(([nivel, n]) => `Nivel ${nivel}: ${n}`)
              .join(' · ')}
          </p>
          <p>
            Por área:{' '}
            {Object.entries(informe.por_area || {})
              .map(([area, n]) => `${area}: ${n}`)
              .join(' · ') || '—'}
          </p>
          {informe.errores && informe.errores.length > 0 && (
            <>
              <p className="texto-error">{informe.errores.length} preguntas con errores (no se cargaron):</p>
              <ul className="lista-eventos">
                {informe.errores.map((e) => (
                  <li key={e.indice}>
                    Pregunta {e.indice}
                    {e.id ? ` (${e.id})` : ''}: {e.errores.join(' ')}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  )
}

function Tiempos({ partida, accion }) {
  const [respuesta, setRespuesta] = useState(partida.segundos_respuesta)
  const [votacion, setVotacion] = useState(partida.segundos_votacion)
  const [llamada, setLlamada] = useState(partida.segundos_llamada)

  return (
    <section className="tarjeta">
      <h2>Tiempos</h2>
      <p className="texto-suave">
        Actuales: respuesta {partida.segundos_respuesta} s · votación {partida.segundos_votacion} s · llamada +
        {partida.segundos_llamada} s. Para la clase deben ser 60 / 60 / 20.
      </p>
      <div className="ajuste">
        <label>
          Respuesta <input type="number" value={respuesta} onChange={(e) => setRespuesta(e.target.value)} />
        </label>
        <label>
          Votación <input type="number" value={votacion} onChange={(e) => setVotacion(e.target.value)} />
        </label>
        <label>
          Llamada <input type="number" value={llamada} onChange={(e) => setLlamada(e.target.value)} />
        </label>
        <button
          type="button"
          className="boton chico"
          onClick={() =>
            accion(
              'admin_configurar_tiempos',
              { p_respuesta: Number(respuesta), p_votacion: Number(votacion), p_llamada: Number(llamada) },
              'Tiempos guardados.',
            )
          }
        >
          Guardar tiempos
        </button>
      </div>
    </section>
  )
}

function NuevaPartida({ accion }) {
  const [texto, setTexto] = useState('')
  return (
    <section className="tarjeta peligro">
      <h2>Nueva partida</h2>
      <p>
        Borra vidas, notas y comodines de todos los equipos. Antes de reiniciar se guarda una copia de las notas. Para
        confirmar escribe <strong>REINICIAR</strong>.
      </p>
      <div className="ajuste">
        <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="REINICIAR" aria-label="Confirmación" className="ancho" />
        <button
          type="button"
          className="boton peligro"
          disabled={texto.trim() !== 'REINICIAR'}
          onClick={async () => {
            const ok = await accion('admin_nueva_partida', { p_confirmacion: texto }, 'Nueva partida lista. Las notas anteriores quedaron guardadas.')
            if (ok) setTexto('')
          }}
        >
          Nueva partida
        </button>
      </div>
    </section>
  )
}
