import { useEffect, useRef, useState } from 'react'
import { llamar } from '../conexion.js'
import { usarCuentaRegresiva, usarReloj } from '../reloj.js'
import Aviso from '../componentes/Aviso.jsx'
import Cronometro from '../componentes/Cronometro.jsx'
import Opciones from '../componentes/Opciones.jsx'
import Vidas from '../componentes/Vidas.jsx'
import { EtiquetaArea, NOMBRE_JUEGO, PieEquipo, Titulo } from '../componentes/Marca.jsx'

// MODO MESA: cada persona juega sola desde su celular (escanea el QR).
// Toda la lógica vive en el servidor; aquí solo se muestra el estado.

const CLAVE_PARTIDA = 'qqa_mesa_partida'
const CLAVE_JUGADOR = 'qqa_mesa_jugador'
const EQUIPOS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

function leerLocal(clave) {
  try {
    return localStorage.getItem(clave)
  } catch {
    return null
  }
}

function guardarLocal(clave, valor) {
  try {
    if (valor === null) localStorage.removeItem(clave)
    else localStorage.setItem(clave, valor)
  } catch {
    // Si el navegador no deja guardar, la partida dura mientras la pestaña esté abierta
  }
}

function leerJugador() {
  try {
    return JSON.parse(leerLocal(CLAVE_JUGADOR)) || { nombre: '', equipo: '' }
  } catch {
    return { nombre: '', equipo: '' }
  }
}

export default function VistaMesa() {
  usarReloj()
  const [partida, setPartida] = useState(null)
  const [cargando, setCargando] = useState(() => Boolean(leerLocal(CLAVE_PARTIDA)))
  const [aviso, setAviso] = useState('')

  // Si recargan la página, se continúa la partida guardada
  useEffect(() => {
    const id = leerLocal(CLAVE_PARTIDA)
    if (!id) return
    llamar('mesa_estado', { p_id: id })
      .then((datos) => setPartida(datos))
      .catch(() => guardarLocal(CLAVE_PARTIDA, null))
      .finally(() => setCargando(false))
  }, [])

  async function accion(funcion, parametros = {}) {
    setAviso('')
    try {
      const datos = await llamar(funcion, { p_id: partida.id, ...parametros })
      setPartida(datos)
      return true
    } catch (e) {
      setAviso(e.message)
      // Se pide el estado real por si el servidor ya avanzó (por ejemplo, tiempo agotado)
      try {
        setPartida(await llamar('mesa_estado', { p_id: partida.id }))
      } catch {
        // se mantiene lo que había
      }
      return false
    }
  }

  async function empezar(nombre, equipo) {
    setAviso('')
    try {
      const datos = await llamar('mesa_iniciar', { p_nombre: nombre, p_equipo: equipo })
      guardarLocal(CLAVE_PARTIDA, datos.id)
      guardarLocal(CLAVE_JUGADOR, JSON.stringify({ nombre, equipo }))
      setPartida(datos)
    } catch (e) {
      setAviso(e.message)
    }
  }

  function jugarOtraVez() {
    guardarLocal(CLAVE_PARTIDA, null)
    setPartida(null)
    setAviso('')
  }

  let contenido
  if (cargando) {
    contenido = <p className="mensaje-espera">Cargando…</p>
  } else if (!partida) {
    contenido = <Registro alEmpezar={empezar} />
  } else if (partida.fase === 'terminada') {
    contenido = <PantallaFinal partida={partida} alJugarOtraVez={jugarOtraVez} />
  } else if (partida.fase === 'resultado') {
    contenido = <PantallaResultado partida={partida} alSiguiente={() => accion('mesa_siguiente')} />
  } else {
    contenido = <PantallaPregunta key={partida.pregunta.inicio} partida={partida} accion={accion} />
  }

  return (
    <main className="vista-mesa">
      {partida && partida.fase !== 'terminada' && <Marcador partida={partida} />}
      <Aviso mensaje={aviso} alCerrar={() => setAviso('')} />
      {contenido}
      <PieEquipo />
    </main>
  )
}

function Marcador({ partida }) {
  return (
    <div className="mesa-marcador" data-prueba="marcador">
      <span className="mesa-progreso">
        Pregunta {partida.pregunta ? partida.pregunta.numero : partida.preguntas_respondidas} de {partida.total_preguntas}
      </span>
      <Vidas vidas={partida.vidas} />
      <span className="esquina-nota" data-prueba="nota">
        Nota: {Number(partida.nota).toFixed(1)}
      </span>
    </div>
  )
}

function Registro({ alEmpezar }) {
  const guardado = leerJugador()
  const [nombre, setNombre] = useState(guardado.nombre || '')
  const [equipo, setEquipo] = useState(String(guardado.equipo || ''))
  const [enviando, setEnviando] = useState(false)
  const valido = nombre.trim().length >= 3 && equipo !== ''

  async function enviar(evento) {
    evento.preventDefault()
    if (!valido) return
    setEnviando(true)
    try {
      await alEmpezar(nombre.trim(), Number(equipo))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="tarjeta-ingreso mesa-registro">
      <Titulo />
      <p className="mesa-bienvenida" data-prueba="bienvenida">
        Pon a prueba lo que sabes de gestión de proyectos. 6 preguntas, 3 vidas y 2 comodines.
      </p>
      <ul className="mesa-reglas">
        <li>60 segundos por pregunta; si se acaba el tiempo, pierdes una vida.</li>
        <li>Cada error también quita una vida.</li>
        <li>Comodines, una vez cada uno: 50:50 y Cambiar pregunta.</li>
      </ul>
      <form onSubmit={enviar}>
        <label htmlFor="nombre">Nombre completo</label>
        <input
          id="nombre"
          type="text"
          autoComplete="name"
          value={nombre}
          maxLength={80}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="Ej.: Ana María Gómez"
        />
        <label htmlFor="equipo">Equipo de trabajo</label>
        <select id="equipo" value={equipo} onChange={(e) => setEquipo(e.target.value)}>
          <option value="">Elige tu equipo</option>
          {EQUIPOS.map((n) => (
            <option key={n} value={n}>
              Equipo {n}
            </option>
          ))}
        </select>
        <button type="submit" className="boton primario" disabled={!valido || enviando}>
          {enviando ? 'Empezando…' : 'Empezar'}
        </button>
      </form>
    </div>
  )
}

function PantallaPregunta({ partida, accion }) {
  const { pregunta } = partida
  const segundos = usarCuentaRegresiva(pregunta.fin)
  const [ocupado, setOcupado] = useState(false)
  const avisoTiempo = useRef(false)
  const accionRef = useRef(accion)
  accionRef.current = accion
  const agotado = segundos !== null && segundos <= 0

  // Cuando la cuenta llega a 0 se avisa al servidor, que comprueba con su propio reloj.
  // Si el servidor dice que aún queda tiempo (relojes distintos), se reintenta.
  useEffect(() => {
    if (!agotado || avisoTiempo.current) return undefined
    avisoTiempo.current = true
    let cancelado = false
    let temporizador = null
    const avisar = async () => {
      const ok = await accionRef.current('mesa_responder', { p_opcion: null })
      if (!ok && !cancelado) temporizador = setTimeout(avisar, 1000)
    }
    temporizador = setTimeout(avisar, 300)
    return () => {
      cancelado = true
      clearTimeout(temporizador)
    }
  }, [agotado])

  async function comodin(funcion) {
    setOcupado(true)
    try {
      await accion(funcion)
    } finally {
      setOcupado(false)
    }
  }

  const bloqueado = ocupado || agotado

  return (
    <div className="panel-juego">
      <div className="mesa-cabecera-pregunta">
        <span className="mesa-datos-pregunta">
          <EtiquetaArea area={pregunta.area} />
          <span className="texto-suave">Nivel {pregunta.nivel}</span>
        </span>
        <Cronometro fin={pregunta.fin} />
      </div>
      <p className="enunciado" data-prueba="enunciado">
        {pregunta.enunciado}
      </p>
      <Opciones
        opciones={pregunta.opciones}
        quitadas={pregunta.opciones_quitadas || []}
        deshabilitadas={bloqueado}
        alElegir={(op) => accion('mesa_responder', { p_opcion: op })}
      />
      <div className="comodines">
        <button
          type="button"
          className={partida.usado_5050 ? 'comodin gastado' : 'comodin'}
          disabled={bloqueado || partida.usado_5050}
          onClick={() => comodin('mesa_usar_5050')}
          data-comodin="5050"
        >
          50:50
        </button>
        <button
          type="button"
          className={partida.usado_cambio ? 'comodin gastado' : 'comodin'}
          disabled={bloqueado || partida.usado_cambio}
          onClick={() => comodin('mesa_cambiar_pregunta')}
          data-comodin="cambio"
        >
          Cambiar pregunta
        </button>
      </div>
    </div>
  )
}

function PantallaResultado({ partida, alSiguiente }) {
  const { pregunta, resultado } = partida
  const [enviando, setEnviando] = useState(false)
  let titulo = '¡Correcto! +0.5'
  if (!resultado.acerto) titulo = resultado.tiempo_agotado ? 'Se acabó el tiempo — pierdes una vida' : 'Incorrecto — pierdes una vida'

  async function siguiente() {
    setEnviando(true)
    try {
      await alSiguiente()
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="panel-juego">
      <p className={resultado.acerto ? 'resultado correcto' : 'resultado incorrecto'} data-prueba="resultado">
        {titulo}
      </p>
      {pregunta && <EtiquetaArea area={pregunta.area} />}
      {pregunta && <p className="enunciado chico">{pregunta.enunciado}</p>}
      {pregunta && (
        <Opciones
          opciones={pregunta.opciones}
          quitadas={pregunta.opciones_quitadas || []}
          correcta={resultado.correcta}
          marcada={resultado.opcion}
        />
      )}
      <p className="explicacion" data-prueba="explicacion">
        {resultado.explicacion}
      </p>
      <button type="button" className="boton primario mesa-siguiente" onClick={siguiente} disabled={enviando} data-prueba="siguiente">
        {partida.estado === 'terminada' ? 'Ver mi nota' : 'Siguiente'}
      </button>
    </div>
  )
}

function PantallaFinal({ partida, alJugarOtraVez }) {
  return (
    <div className="mensaje-espera final mesa-final">
      <p className="mesa-final-marca">{NOMBRE_JUEGO}</p>
      <h2>¡Terminaste!</h2>
      <p className="nota-final" data-prueba="nota-final">
        Tu nota: {Number(partida.nota).toFixed(1)}
      </p>
      <p>
        Aciertos: <strong data-prueba="aciertos">{partida.aciertos}</strong> de {partida.preguntas_respondidas}
      </p>
      <p>
        Vidas restantes: <Vidas vidas={partida.vidas} /> <strong data-prueba="vidas-restantes">{partida.vidas}</strong>
      </p>
      <p className="texto-suave">
        {partida.nombre} · Equipo {partida.equipo}
      </p>
      <button type="button" className="boton primario" onClick={alJugarOtraVez} data-prueba="jugar-otra-vez">
        Jugar otra vez
      </button>
    </div>
  )
}
