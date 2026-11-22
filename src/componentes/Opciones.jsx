import { useState } from 'react'

const LETRAS = ['A', 'B', 'C', 'D']

// Las 4 opciones en forma de cápsula. Si se pasa "alElegir", al tocar una
// opción se pide confirmación para evitar toques accidentales.
export default function Opciones({ opciones, quitadas = [], correcta = null, marcada = null, deshabilitadas = false, alElegir }) {
  const [pendiente, setPendiente] = useState(null)
  const [enviando, setEnviando] = useState(false)

  if (!opciones) return null

  async function confirmar() {
    setEnviando(true)
    try {
      await alElegir(pendiente)
    } finally {
      setEnviando(false)
      setPendiente(null)
    }
  }

  return (
    <div className="opciones-contenedor">
      <div className="opciones">
        {LETRAS.map((letra) => {
          const quitada = Boolean(quitadas && quitadas.includes(letra))
          const clases = ['opcion']
          if (quitada) clases.push('quitada')
          if (correcta && letra === correcta) clases.push('correcta')
          if (correcta && marcada === letra && letra !== correcta) clases.push('incorrecta')
          if (!correcta && marcada === letra) clases.push('marcada')
          if (pendiente === letra) clases.push('pendiente')
          const bloqueada = deshabilitadas || quitada || !alElegir || enviando
          return (
            <button
              key={letra}
              type="button"
              className={clases.join(' ')}
              disabled={bloqueada}
              data-opcion={letra}
              onClick={() => setPendiente(letra)}
            >
              <span className="opcion-letra">{letra}:</span>
              <span className="opcion-texto">{quitada ? '—' : opciones[letra]}</span>
              {correcta && letra === correcta && <span className="opcion-marca">Correcta</span>}
              {correcta && marcada === letra && letra !== correcta && <span className="opcion-marca">Incorrecta</span>}
            </button>
          )
        })}
      </div>
      {pendiente && alElegir && !deshabilitadas && (
        <div className="confirmacion" role="dialog">
          <p>¿Confirmar {pendiente}?</p>
          <div className="confirmacion-botones">
            <button type="button" className="boton primario" onClick={confirmar} disabled={enviando} data-prueba="confirmar">
              Sí, confirmar {pendiente}
            </button>
            <button type="button" className="boton" onClick={() => setPendiente(null)} disabled={enviando}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
