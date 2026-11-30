import { llamar, usarEstado } from '../conexion.js'
import { usarReloj, usarVerificadorTiempos } from '../reloj.js'
import Cronometro from '../componentes/Cronometro.jsx'
import Opciones from '../componentes/Opciones.jsx'
import { EtiquetaArea, PieEquipo, Titulo as Marca } from '../componentes/Marca.jsx'

function Titulo() {
  return <Marca grande />
}

function Versus({ duelo }) {
  return (
    <div className="versus">
      <span className="versus-equipo">Equipo {duelo.equipo_a}</span>
      <span className="versus-vs">VS</span>
      <span className="versus-equipo">Equipo {duelo.equipo_b}</span>
    </div>
  )
}

export default function PantallaGeneral() {
  usarReloj()
  const { estado, refrescar } = usarEstado(() => llamar('estado_pantalla'))

  const enJuego = estado && (estado.estado === 'respondiendo' || estado.estado === 'votacion_publico')
  const fin = estado
    ? estado.estado === 'votacion_publico'
      ? estado.votacion && estado.votacion.fin_votacion
      : estado.duelo && estado.duelo.fin_respuesta
    : null
  usarVerificadorTiempos(Boolean(enJuego), fin, refrescar)

  if (!estado) {
    return (
      <main className="pantalla-general">
        <Titulo />
        <p className="mensaje-grande">Conectando…</p>
        <PieEquipo />
      </main>
    )
  }

  const { duelo, pregunta, resultado } = estado
  let contenido = null

  if (estado.estado === 'sin_iniciar') {
    contenido = (
      <>
        <Titulo />
        <p className="mensaje-grande">Esperando que inicie la partida</p>
      </>
    )
  } else if (estado.estado === 'presentando_duelo' && duelo) {
    contenido = (
      <>
        <p className="etiqueta-duelo">Duelo {duelo.numero}</p>
        <Versus duelo={duelo} />
        <p className="mensaje-mediano">Prepárense…</p>
      </>
    )
  } else if (estado.estado === 'respondiendo' && duelo) {
    const otro = duelo.equipo_que_fallo === duelo.equipo_a ? duelo.equipo_b : duelo.equipo_a
    contenido = (
      <>
        <div className="cabecera-duelo">
          <Versus duelo={duelo} />
          <Cronometro fin={duelo.fin_respuesta} grande />
        </div>
        {duelo.equipo_que_fallo && (
          <p className="aviso-fallo" data-prueba="aviso-fallo">
            Equipo {duelo.equipo_que_fallo} falló — turno de Equipo {otro}
          </p>
        )}
        {pregunta && (
          <>
            <EtiquetaArea area={pregunta.area} />
            <p className="enunciado grande">{pregunta.enunciado}</p>
            <Opciones opciones={pregunta.opciones} />
          </>
        )}
      </>
    )
  } else if (estado.estado === 'votacion_publico' && duelo) {
    contenido = (
      <>
        <Versus duelo={duelo} />
        <p className="mensaje-grande pausa">Tiempo pausado — votación del público</p>
        <Cronometro fin={estado.votacion && estado.votacion.fin_votacion} grande etiqueta="Votación" />
        {pregunta && <EtiquetaArea area={pregunta.area} />}
        {pregunta && <p className="enunciado">{pregunta.enunciado}</p>}
      </>
    )
  } else if (estado.estado === 'mostrando_resultado' && duelo) {
    contenido = (
      <>
        <Versus duelo={duelo} />
        {pregunta && <EtiquetaArea area={pregunta.area} />}
        {pregunta && <p className="enunciado">{pregunta.enunciado}</p>}
        {pregunta && resultado && <Opciones opciones={pregunta.opciones} correcta={resultado.correcta} />}
        {resultado && (
          <>
            <p className="desenlace" data-prueba="desenlace">{resultado.desenlace}</p>
            <p className="explicacion">{resultado.explicacion}</p>
          </>
        )}
      </>
    )
  } else if (estado.estado === 'finalizada') {
    let texto = 'Partida finalizada'
    if (estado.ganador) texto = `¡Ganador: Equipo ${estado.ganador}!`
    else if (estado.empate_entre && estado.empate_entre.length === 2) {
      texto = `Empate entre Equipo ${estado.empate_entre[0]} y Equipo ${estado.empate_entre[1]}`
    }
    contenido = (
      <>
        <Titulo />
        <p className="mensaje-final" data-prueba="final">{texto}</p>
        {resultado && <p className="desenlace chico">{resultado.desenlace}</p>}
      </>
    )
  }

  return (
    <main className={`pantalla-general estado-${estado.estado}`}>
      {contenido}
      <PieEquipo />
    </main>
  )
}
