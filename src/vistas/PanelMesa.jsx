import { useCallback, useEffect, useRef, useState } from 'react'
import { esSesionInvalida, llamar } from '../conexion.js'
import { csvMesaIntentos, csvMesaPorPersona, descargarArchivo, fechaArchivo } from '../csv.js'
import Aviso from '../componentes/Aviso.jsx'
import CargaPreguntas from '../componentes/CargaPreguntas.jsx'

// Pestaña "Modo mesa" del panel: partidas individuales jugadas desde el QR.
// No usa Realtime: pide la lista cada 5 segundos.

const NOMBRES_ESTADO = { jugando: 'Jugando', terminada: 'Terminada' }

function hora(valor) {
  return valor ? new Date(valor).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }) : ''
}

export default function PanelMesa({ token, alSesionInvalida }) {
  const [datos, setDatos] = useState(null)
  const [aviso, setAviso] = useState({ mensaje: '', tipo: 'error' })
  const [confirmacion, setConfirmacion] = useState('')
  const alSesionInvalidaRef = useRef(alSesionInvalida)
  alSesionInvalidaRef.current = alSesionInvalida

  const refrescar = useCallback(async () => {
    try {
      setDatos(await llamar('admin_mesa_listar', { p_token: token }))
    } catch (e) {
      if (esSesionInvalida(e)) alSesionInvalidaRef.current()
      else setAviso({ mensaje: e.message, tipo: 'error' })
    }
  }, [token])

  useEffect(() => {
    refrescar()
    const intervalo = setInterval(refrescar, 5000)
    return () => clearInterval(intervalo)
  }, [refrescar])

  async function accion(funcion, parametros = {}, mensajeOk = '') {
    setAviso({ mensaje: '', tipo: 'error' })
    try {
      const resultado = await llamar(funcion, { p_token: token, ...parametros })
      if (mensajeOk) setAviso({ mensaje: mensajeOk, tipo: 'exito' })
      await refrescar()
      return resultado
    } catch (e) {
      setAviso({ mensaje: e.message, tipo: 'error' })
      return null
    }
  }

  async function descargar(tipo) {
    const exportado = await accion('admin_mesa_exportar')
    if (!exportado) return
    if (tipo === 'persona') {
      descargarArchivo(`notas_mesa_profesor_${fechaArchivo()}.csv`, csvMesaPorPersona(exportado.por_persona))
    } else {
      descargarArchivo(`intentos_mesa_${fechaArchivo()}.csv`, csvMesaIntentos(exportado.intentos))
    }
  }

  if (!datos) {
    return (
      <div className="pestana-contenido">
        <Aviso mensaje={aviso.mensaje} tipo={aviso.tipo} />
        <p>Cargando…</p>
      </div>
    )
  }

  const { resumen, partidas } = datos
  const urlQr = window.location.origin + window.location.pathname + '#/qr'
  const sinPreguntas = Number(datos.preguntas['1']) + Number(datos.preguntas['2']) + Number(datos.preguntas['3']) === 0

  return (
    <div className="pestana-contenido">
      <Aviso mensaje={aviso.mensaje} tipo={aviso.tipo} alCerrar={() => setAviso({ mensaje: '', tipo: 'error' })} />

      {sinPreguntas && <Aviso mensaje="No hay preguntas cargadas: carga preguntas.json antes de que la gente juegue." />}

      <section className="tarjeta admin-estado">
        <div>
          <span className="etiqueta">Personas distintas</span>
          <strong data-prueba="mesa-personas">{resumen.personas}</strong>
        </div>
        <div>
          <span className="etiqueta">Partidas totales</span>
          <strong data-prueba="mesa-partidas">{resumen.partidas}</strong>
        </div>
        <div>
          <span className="etiqueta">Nota promedio (terminadas)</span>
          <strong data-prueba="mesa-promedio">
            {resumen.nota_promedio === null ? '—' : Number(resumen.nota_promedio).toFixed(2)}
          </strong>
        </div>
        <div className="admin-botones">
          <button type="button" className="boton primario" onClick={() => descargar('persona')} data-prueba="descargar-notas-profesor">
            Descargar notas para el profesor
          </button>
          <button type="button" className="boton" onClick={() => descargar('intentos')} data-prueba="descargar-intentos">
            Descargar todos los intentos
          </button>
        </div>
      </section>

      <p className="mesa-barra-qr">
        <a className="boton" href={urlQr} target="_blank" rel="noopener" data-prueba="ver-qr">
          Ver QR
        </a>
        <span className="texto-suave">{datos.segundos_pregunta} s por pregunta · Se actualiza cada 5 s.</span>
      </p>

      <section className="tarjeta">
        <h2>Partidas ({partidas.length})</h2>
        <div className="tabla-contenedor">
          <table className="tabla-equipos" data-prueba="tabla-mesa">
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Equipo</th>
                <th>Nota</th>
                <th>Aciertos</th>
                <th>Estado</th>
                <th>Hora</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {partidas.length === 0 && (
                <tr>
                  <td colSpan={7} className="texto-suave">
                    Aún no hay partidas.
                  </td>
                </tr>
              )}
              {partidas.map((p) => (
                <FilaPartida key={p.id} partida={p} accion={accion} />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <CargaPreguntas estado={{ preguntas: { total: datos.preguntas } }} accion={accion} />

      <section className="tarjeta peligro">
        <h2>Borrar partidas del modo mesa</h2>
        <p>
          Úsalo solo para limpiar los ensayos antes de la clase. Descarga primero los CSV. Para confirmar escribe{' '}
          <strong>BORRAR</strong>.
        </p>
        <div className="ajuste">
          <input value={confirmacion} onChange={(e) => setConfirmacion(e.target.value)} placeholder="BORRAR" aria-label="Confirmación borrar" className="ancho" />
          <button
            type="button"
            className="boton peligro"
            disabled={confirmacion.trim() !== 'BORRAR'}
            onClick={async () => {
              const ok = await accion('admin_mesa_borrar_todo', { p_confirmacion: confirmacion.trim() }, 'Partidas del modo mesa borradas.')
              if (ok) setConfirmacion('')
            }}
          >
            Borrar todas
          </button>
        </div>
      </section>
    </div>
  )
}

// Fila de la tabla con su botón "Borrar". La confirmación aparece en la misma fila.
function FilaPartida({ partida, accion }) {
  const [confirmando, setConfirmando] = useState(false)
  const [borrando, setBorrando] = useState(false)

  async function borrar() {
    setBorrando(true)
    const ok = await accion('mesa_borrar_partida', { p_id: partida.id }, `Partida de ${partida.nombre} borrada.`)
    if (!ok) {
      setBorrando(false)
      setConfirmando(false)
    }
  }

  return (
    <tr data-partida={partida.id}>
      <td>{partida.nombre}</td>
      <td>Equipo {partida.equipo}</td>
      <td>{Number(partida.nota).toFixed(1)}</td>
      <td>
        {partida.aciertos} de {partida.preguntas_respondidas}
      </td>
      <td>{NOMBRES_ESTADO[partida.estado] || partida.estado}</td>
      <td>{hora(partida.creada)}</td>
      <td className="celda-borrar">
        {confirmando ? (
          <span className="confirmar-fila">
            ¿Borrar a {partida.nombre}?{' '}
            <button type="button" className="boton chico peligro" onClick={borrar} disabled={borrando} data-prueba="borrar-si">
              Sí
            </button>{' '}
            <button type="button" className="boton chico" onClick={() => setConfirmando(false)} disabled={borrando} data-prueba="borrar-no">
              No
            </button>
          </span>
        ) : (
          <button type="button" className="boton chico" onClick={() => setConfirmando(true)} data-prueba="borrar-partida">
            Borrar
          </button>
        )}
      </td>
    </tr>
  )
}
