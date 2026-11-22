import { useState } from 'react'

// Los tres comodines del equipo. Los gastados aparecen tachados y deshabilitados.
export default function Comodines({ equipo, puedeUsar, equipos, alUsar5050, alUsarPublico, alLlamar }) {
  const [eligiendoAmigo, setEligiendoAmigo] = useState(false)
  const [ocupado, setOcupado] = useState(false)

  async function ejecutar(accion) {
    setOcupado(true)
    try {
      await accion()
    } finally {
      setOcupado(false)
    }
  }

  const bloqueado = !puedeUsar || ocupado

  return (
    <div className="comodines-contenedor">
      <div className="comodines">
        <button
          type="button"
          className={equipo.usado_5050 ? 'comodin gastado' : 'comodin'}
          disabled={bloqueado || equipo.usado_5050}
          onClick={() => ejecutar(alUsar5050)}
          data-comodin="5050"
        >
          50:50
        </button>
        <button
          type="button"
          className={equipo.usado_publico ? 'comodin gastado' : 'comodin'}
          disabled={bloqueado || equipo.usado_publico}
          onClick={() => ejecutar(alUsarPublico)}
          data-comodin="publico"
        >
          Público
        </button>
        <button
          type="button"
          className={equipo.usado_llamada ? 'comodin gastado' : 'comodin'}
          disabled={bloqueado || equipo.usado_llamada}
          onClick={() => setEligiendoAmigo(!eligiendoAmigo)}
          data-comodin="llamada"
        >
          Llamada a un amigo
        </button>
      </div>

      {eligiendoAmigo && !equipo.usado_llamada && puedeUsar && (
        <div className="elegir-amigo">
          <p>¿A qué equipo quieres llamar?</p>
          <div className="lista-amigos">
            {(equipos || []).map((e) => (
              <button
                key={e.id}
                type="button"
                className="boton"
                disabled={!e.disponible || ocupado}
                data-amigo={e.id}
                onClick={() =>
                  ejecutar(async () => {
                    const ok = await alLlamar(e.id)
                    if (ok) setEligiendoAmigo(false)
                  })
                }
              >
                {e.nombre}
              </button>
            ))}
          </div>
          <button type="button" className="boton" onClick={() => setEligiendoAmigo(false)}>
            Cancelar
          </button>
        </div>
      )}
    </div>
  )
}
