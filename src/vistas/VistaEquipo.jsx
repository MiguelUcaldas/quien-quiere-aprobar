import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { borrarSesion, esSesionInvalida, leerSesion, llamar, usarEstado } from '../conexion.js'
import { usarReloj, usarVerificadorTiempos } from '../reloj.js'
import Aviso from '../componentes/Aviso.jsx'
import BarrasPublico from '../componentes/BarrasPublico.jsx'
import Comodines from '../componentes/Comodines.jsx'
import Cronometro from '../componentes/Cronometro.jsx'
import Opciones from '../componentes/Opciones.jsx'
import Vidas from '../componentes/Vidas.jsx'
import { EtiquetaArea, PieEquipo } from '../componentes/Marca.jsx'

function Esquina({ equipo }) {
  return (
    <div className="esquina-equipo" data-prueba="esquina">
      <strong>{equipo.nombre}</strong>
      <Vidas vidas={equipo.vidas} />
      <span className="esquina-nota" data-prueba="nota">
        Nota: {Number(equipo.nota).toFixed(1)}
      </span>
    </div>
  )
}

function MensajeEspera({ titulo, texto }) {
  return (
    <div className="mensaje-espera">
      <h2>{titulo}</h2>
      {texto && <p>{texto}</p>}
    </div>
  )
}

export default function VistaEquipo() {
  usarReloj()
  const sesion = leerSesion()
  const token = sesion && sesion.rol === 'equipo' ? sesion.token : null
  const [aviso, setAviso] = useState('')
  const [salir, setSalir] = useState(false)

  const { estado, error, refrescar } = usarEstado(() => llamar('estado_equipo', { p_token: token }))

  // Latido cada 10 s para que el moderador vea que el equipo está conectado
  useEffect(() => {
    if (!token) return undefined
    const enviarLatido = () => llamar('latido', { p_token: token }).catch(() => {})
    enviarLatido()
    const intervalo = setInterval(enviarLatido, 10000)
    return () => clearInterval(intervalo)
  }, [token])

  useEffect(() => {
    if (esSesionInvalida(error)) {
      borrarSesion()
      setSalir(true)
    }
  }, [error])

  const partidaEstado = estado ? estado.partida.estado : null
  const participa =
    estado &&
    (estado.en_duelo ||
      (estado.como_amigo && estado.como_amigo.estado === 'activo') ||
      (estado.votacion && !estado.votacion.ya_vote && !estado.en_duelo))
  const enJuego = partidaEstado === 'respondiendo' || partidaEstado === 'votacion_publico'
  const fin =
    estado && estado.duelo
      ? partidaEstado === 'votacion_publico'
        ? estado.votacion && estado.votacion.fin_votacion
        : estado.duelo.fin_respuesta
      : null
  usarVerificadorTiempos(Boolean(participa && enJuego), fin, refrescar)

  if (!token || salir) return <Navigate to="/" replace />
  if (!estado) {
    return (
      <main className="vista-equipo">
        <p className="mensaje-espera">{error ? error.message : 'Cargando…'}</p>
      </main>
    )
  }

  async function accion(funcion, parametros = {}) {
    setAviso('')
    try {
      await llamar(funcion, { p_token: token, ...parametros })
      await refrescar()
      return true
    } catch (e) {
      setAviso(e.message)
      await refrescar()
      return false
    }
  }

  const { equipo, duelo, pregunta, resultado } = estado
  const eliminado = equipo.vidas <= 0
  let contenido

  if (partidaEstado === 'finalizada') {
    let texto = 'Partida finalizada'
    const p = estado.partida
    if (p.ganador) texto = p.ganador === equipo.id ? '¡Tu equipo ganó la partida!' : `Ganador: Equipo ${p.ganador}`
    else if (p.empate_entre && p.empate_entre.length === 2) texto = `Empate entre Equipo ${p.empate_entre[0]} y Equipo ${p.empate_entre[1]}`
    contenido = (
      <div className="mensaje-espera final">
        <h2>{texto}</h2>
        <p className="nota-final" data-prueba="nota-final">
          Tu nota final: {Number(equipo.nota).toFixed(1)}
        </p>
        <PieEquipo />
      </div>
    )
  } else if (estado.en_duelo && duelo) {
    contenido = <PantallaDuelo estado={estado} accion={accion} />
  } else if (estado.votacion && partidaEstado === 'votacion_publico') {
    // Votando como público (también los eliminados)
    const v = estado.votacion
    contenido = (
      <div className="panel-juego">
        <p className="rol-banner">Votación del público — ayuda al Equipo {v.llamante}</p>
        <Cronometro fin={v.fin_votacion} etiqueta="Votación" />
        {pregunta && <EtiquetaArea area={pregunta.area} />}
        {pregunta && <p className="enunciado">{pregunta.enunciado}</p>}
        {v.ya_vote ? (
          <>
            <Opciones opciones={pregunta && pregunta.opciones} marcada={v.mi_voto} deshabilitadas />
            <p className="mensaje-ok" data-prueba="voto-registrado">Voto registrado</p>
          </>
        ) : (
          <Opciones opciones={pregunta && pregunta.opciones} alElegir={(op) => accion('votar_publico', { p_opcion: op })} />
        )}
      </div>
    )
  } else if (estado.como_amigo && estado.como_amigo.estado === 'activo' && partidaEstado === 'respondiendo') {
    const amigo = estado.como_amigo
    contenido = (
      <div className="panel-juego">
        <p className="rol-banner" data-prueba="ayudando">Estás ayudando al Equipo {amigo.llamante}</p>
        <Cronometro fin={duelo.fin_respuesta} />
        {pregunta && <EtiquetaArea area={pregunta.area} />}
        {pregunta && <p className="enunciado">{pregunta.enunciado}</p>}
        <Opciones
          opciones={pregunta && pregunta.opciones}
          quitadas={amigo.opciones_quitadas || []}
          alElegir={(op) => accion('responder', { p_opcion: op })}
        />
      </div>
    )
  } else if (estado.como_amigo && estado.como_amigo.respondi && !resultado) {
    contenido = <MensajeEspera titulo={`Respondiste por el Equipo ${estado.como_amigo.llamante}`} texto="Esperando el resultado del duelo." />
  } else if (resultado && partidaEstado === 'mostrando_resultado' && (resultado.votos_emitidos > 0 || resultado.ayude)) {
    contenido = (
      <div className="panel-juego">
        {resultado.ayude && (
          <p className={resultado.ayuda_correcta ? 'resultado correcto' : 'resultado incorrecto'}>
            {resultado.ayuda_correcta ? 'Tu ayuda fue correcta: +0.5' : 'Tu ayuda no fue correcta'}
          </p>
        )}
        {resultado.votos_emitidos > 0 && (
          <p className={resultado.votos_correctos > 0 ? 'resultado correcto' : 'resultado incorrecto'} data-prueba="resultado-voto">
            {resultado.votos_correctos > 0
              ? `Tu voto fue correcto: +${(0.5 * resultado.votos_correctos).toFixed(1)}`
              : 'Tu voto no fue correcto'}
          </p>
        )}
        <p className="desenlace">{resultado.desenlace}</p>
        {eliminado && <p className="texto-suave">Fuiste eliminado. Aún puedes ganar décimas votando como público o ayudando como amigo.</p>}
      </div>
    )
  } else if (eliminado) {
    contenido = (
      <MensajeEspera
        titulo="Fuiste eliminado"
        texto="Aún puedes ganar décimas votando como público o ayudando como amigo."
      />
    )
  } else if (partidaEstado === 'sin_iniciar') {
    contenido = <MensajeEspera titulo="Esperando que inicie la partida" />
  } else {
    contenido = (
      <MensajeEspera
        titulo="Aún no es tu turno"
        texto={duelo ? `Duelo ${duelo.numero}: Equipo ${duelo.equipo_a} VS Equipo ${duelo.equipo_b}` : null}
      />
    )
  }

  return (
    <main className="vista-equipo">
      <Esquina equipo={equipo} />
      <Aviso mensaje={aviso} alCerrar={() => setAviso('')} />
      {contenido}
    </main>
  )
}

function PantallaDuelo({ estado, accion }) {
  const { equipo, duelo, pregunta, resultado, partida } = estado
  const miLlamada = estado.mi_llamada
  const llamadaActiva = miLlamada && miLlamada.estado === 'activo'
  const miRespuesta = estado.mi_respuesta
  const quitadas = estado.opciones_quitadas || []

  if (partida.estado === 'presentando_duelo') {
    return (
      <div className="mensaje-espera turno">
        <h2>¡Te toca!</h2>
        <p className="versus-chico">
          Equipo {duelo.equipo_a} VS Equipo {duelo.equipo_b}
        </p>
        <p>La pregunta aparecerá en un momento.</p>
      </div>
    )
  }

  if (partida.estado === 'mostrando_resultado' && resultado) {
    return (
      <div className="panel-juego">
        <p className={resultado.acerte ? 'resultado correcto' : 'resultado incorrecto'} data-prueba="resultado-duelo">
          {resultado.acerte ? '¡Correcto! +0.5' : 'Incorrecto — pierdes una vida'}
        </p>
        {pregunta && <EtiquetaArea area={pregunta.area} />}
        {pregunta && <p className="enunciado">{pregunta.enunciado}</p>}
        <Opciones
          opciones={pregunta && pregunta.opciones}
          quitadas={quitadas}
          correcta={resultado.correcta}
          marcada={miRespuesta && miRespuesta.opcion}
        />
        <p className="explicacion">{resultado.explicacion}</p>
        <p className="desenlace">{resultado.desenlace}</p>
      </div>
    )
  }

  const enVotacion = partida.estado === 'votacion_publico'
  const puedeResponder = partida.estado === 'respondiendo' && !miRespuesta && !llamadaActiva
  let banner = null
  if (enVotacion) {
    banner = <p className="rol-banner pausa">Tiempo pausado — votación del público</p>
  } else if (miRespuesta && !miRespuesta.es_correcta) {
    banner = <p className="resultado incorrecto" data-prueba="fallaste">Respuesta incorrecta — esperando al rival</p>
  } else if (llamadaActiva) {
    banner = <p className="rol-banner" data-prueba="esperando-amigo">Esperando la respuesta del Equipo {miLlamada.equipo_amigo}…</p>
  } else if (estado.rival_fallo) {
    banner = <p className="aviso-fallo" data-prueba="rival-fallo">¡Tu rival falló! Es tu turno</p>
  }

  return (
    <div className="panel-juego">
      <div className="cabecera-duelo chica">
        <span className="versus-chico">
          Equipo {duelo.equipo_a} VS Equipo {duelo.equipo_b}
        </span>
        {enVotacion ? (
          <Cronometro fin={estado.votacion && estado.votacion.fin_votacion} etiqueta="Votación" />
        ) : (
          <Cronometro fin={duelo.fin_respuesta} segundosEnPausa={duelo.segundos_en_pausa} />
        )}
      </div>
      {banner}
      {pregunta && <EtiquetaArea area={pregunta.area} />}
        {pregunta && <p className="enunciado">{pregunta.enunciado}</p>}
      <Opciones
        opciones={pregunta && pregunta.opciones}
        quitadas={quitadas}
        marcada={miRespuesta && miRespuesta.opcion}
        deshabilitadas={!puedeResponder}
        alElegir={(op) => accion('responder', { p_opcion: op })}
      />
      {estado.mi_publico && estado.mi_publico.resultado && (
        <BarrasPublico resultado={estado.mi_publico.resultado} quitadas={quitadas} />
      )}
      {estado.mi_publico && estado.mi_publico.estado === 'activo' && (
        <p className="texto-suave">Esperando los votos del público…</p>
      )}
      <Comodines
        equipo={equipo}
        puedeUsar={partida.estado === 'respondiendo' && !miRespuesta}
        equipos={estado.equipos}
        alUsar5050={() => accion('usar_5050')}
        alUsarPublico={() => accion('usar_publico')}
        alLlamar={(amigo) => accion('usar_llamada', { p_equipo_amigo: amigo })}
      />
    </div>
  )
}
