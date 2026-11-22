import { usarCuentaRegresiva } from '../reloj.js'

// Muestra los segundos que faltan. Si el duelo está en pausa, muestra los
// segundos guardados y la palabra "Pausado".
export default function Cronometro({ fin, segundosEnPausa, grande = false, etiqueta }) {
  const segundos = usarCuentaRegresiva(fin)
  const enPausa = !fin && segundosEnPausa !== null && segundosEnPausa !== undefined
  const valor = enPausa ? Number(segundosEnPausa) : segundos
  if (valor === null || valor === undefined) return null
  const enteros = Math.ceil(valor)
  const clases = ['cronometro']
  if (grande) clases.push('grande')
  if (!enPausa && enteros <= 10) clases.push('urgente')
  if (enPausa) clases.push('pausado')
  return (
    <div className={clases.join(' ')} data-prueba="cronometro">
      {etiqueta && <span className="cronometro-etiqueta">{etiqueta}</span>}
      <span className="cronometro-numero">{enteros}</span>
      <span className="cronometro-unidad">{enPausa ? 'Pausado' : 'segundos'}</span>
    </div>
  )
}
