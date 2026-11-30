import { useRef, useState } from 'react'
import { validarArchivoPreguntas } from '../validarPreguntas.js'
import Aviso from './Aviso.jsx'

// Carga del banco de preguntas (.json). Se usa en las dos pestañas del panel.
// "estado.preguntas.disponibles" es opcional: solo lo tiene el modo duelos.
export default function CargaPreguntas({ estado, accion }) {
  const [informe, setInforme] = useState(null)
  const [errorArchivo, setErrorArchivo] = useState('')
  const entrada = useRef(null)
  const disponibles = estado.preguntas.disponibles
  const total = estado.preguntas.total
  const resumen = disponibles
    ? `Disponibles (sin usar en duelos) por nivel: Nivel 1: ${disponibles['1']} de ${total['1']} · Nivel 2: ${disponibles['2']} de ${total['2']} · Nivel 3: ${disponibles['3']} de ${total['3']}`
    : `Preguntas cargadas por nivel: Nivel 1: ${total['1']} · Nivel 2: ${total['2']} · Nivel 3: ${total['3']}`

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
      <p data-prueba="resumen-preguntas">{resumen}</p>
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

