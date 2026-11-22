import { useEffect, useRef, useState } from 'react'
import { llamar } from './conexion.js'

// Diferencia en milisegundos entre el reloj del servidor y el del dispositivo.
// Lo que cuenta es el reloj del servidor; el del dispositivo solo sirve para dibujar.
let diferencia = 0

export function calcularDiferencia(horaServidor, antes, despues) {
  const mitad = (antes + despues) / 2
  return new Date(horaServidor).getTime() - mitad
}

export async function sincronizarReloj() {
  const antes = Date.now()
  const hora = await llamar('hora_servidor')
  const despues = Date.now()
  diferencia = calcularDiferencia(hora, antes, despues)
  return diferencia
}

export function ahoraServidor() {
  return Date.now() + diferencia
}

export function segundosRestantes(fin, ahora = ahoraServidor()) {
  if (!fin) return null
  return Math.max(0, (new Date(fin).getTime() - ahora) / 1000)
}

// Sincroniza al montar y cada 30 segundos.
export function usarReloj() {
  useEffect(() => {
    sincronizarReloj().catch(() => {})
    const intervalo = setInterval(() => sincronizarReloj().catch(() => {}), 30000)
    return () => clearInterval(intervalo)
  }, [])
}

// Devuelve los segundos que faltan para "fin" y se redibuja 4 veces por segundo.
export function usarCuentaRegresiva(fin) {
  const [segundos, setSegundos] = useState(() => segundosRestantes(fin))

  useEffect(() => {
    setSegundos(segundosRestantes(fin))
    if (!fin) return undefined
    const intervalo = setInterval(() => setSegundos(segundosRestantes(fin)), 250)
    return () => clearInterval(intervalo)
  }, [fin])

  return segundos
}

// Mientras haya un cronómetro activo, llama a verificar_tiempos() cada 2 s
// y justo cuando la cuenta local llega a 0. El servidor decide si de verdad venció.
export function usarVerificadorTiempos(activo, fin, alVerificar) {
  const alVerificarRef = useRef(alVerificar)
  alVerificarRef.current = alVerificar

  useEffect(() => {
    if (!activo) return undefined
    const verificar = async () => {
      try {
        const cambio = await llamar('verificar_tiempos')
        if (cambio && alVerificarRef.current) alVerificarRef.current()
      } catch {
        // Se reintenta en el siguiente ciclo
      }
    }
    const intervalo = setInterval(verificar, 2000)
    let temporizador = null
    const restantes = segundosRestantes(fin)
    if (restantes !== null) {
      temporizador = setTimeout(verificar, restantes * 1000 + 150)
    }
    return () => {
      clearInterval(intervalo)
      if (temporizador) clearTimeout(temporizador)
    }
  }, [activo, fin])
}
