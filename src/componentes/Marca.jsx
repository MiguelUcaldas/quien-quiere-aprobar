import { AREAS } from '../validarPreguntas.js'

// Nombre, subtítulo y áreas del juego. Se usa en el ingreso, el modo mesa y la pantalla general.
export const NOMBRE_JUEGO = 'Desafío PMBOK'
export const SUBTITULO_JUEGO = 'Gestión de Proyectos según PMBOK® 6ª edición'
export const TEXTO_PIE = 'Presentado por el Equipo 10 — Gestión de Proyectos según PMBOK (demás gestiones)'

export function Titulo({ grande = false }) {
  return (
    <header className={grande ? 'marca grande' : 'marca'}>
      <h1 className="titulo-juego">{NOMBRE_JUEGO}</h1>
      <p className="subtitulo-juego">
        Gestión de Proyectos según <span className="sin-corte">PMBOK® 6ª edición</span>
      </p>
      <ul className="areas-juego" aria-label="Áreas del PMBOK que entran en el juego">
        {AREAS.map((area) => (
          <li key={area}>{area}</li>
        ))}
      </ul>
    </header>
  )
}

export function PieEquipo() {
  return (
    <footer className="pie-equipo" data-prueba="pie-equipo">
      {TEXTO_PIE}
    </footer>
  )
}

// Etiqueta pequeña con el área de la pregunta (campo "area" del JSON).
export function EtiquetaArea({ area }) {
  if (!area) return null
  return (
    <span className="etiqueta-area" data-prueba="etiqueta-area">
      {area}
    </span>
  )
}
