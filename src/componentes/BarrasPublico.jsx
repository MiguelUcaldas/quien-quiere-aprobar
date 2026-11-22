const LETRAS = ['A', 'B', 'C', 'D']

export default function BarrasPublico({ resultado, quitadas = [] }) {
  if (!resultado) return null
  const porcentajes = resultado.porcentajes || {}
  return (
    <div className="barras-publico" data-prueba="barras-publico">
      <h3>
        Resultado del público ({resultado.total} {resultado.total === 1 ? 'voto' : 'votos'})
      </h3>
      <div className="barras">
        {LETRAS.map((letra) => {
          const valor = Number(porcentajes[letra] || 0)
          return (
            <div key={letra} className={quitadas && quitadas.includes(letra) ? 'barra quitada' : 'barra'}>
              <div className="barra-relleno-contenedor">
                <div className="barra-relleno" style={{ height: `${valor}%` }} />
              </div>
              <span className="barra-valor">{valor}%</span>
              <span className="barra-letra">{letra}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
