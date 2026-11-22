import { createClient } from '@supabase/supabase-js'
import { useCallback, useEffect, useRef, useState } from 'react'

const urlSupabase = import.meta.env.VITE_SUPABASE_URL
const claveAnon = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabase = createClient(urlSupabase, claveAnon, {
  auth: { persistSession: false, autoRefreshToken: false },
})

// Llama una función RPC y lanza un Error con el mensaje en español si falla.
export async function llamar(funcion, parametros = {}) {
  const { data, error } = await supabase.rpc(funcion, parametros)
  if (error) {
    throw new Error(error.message || 'Error de conexión con el servidor.')
  }
  return data
}

export function esSesionInvalida(error) {
  return Boolean(error && error.message && error.message.startsWith('Sesión no válida'))
}

// ---- Sesión guardada en el navegador ----

const CLAVE_SESION = 'qqa_sesion'

export function leerSesion() {
  try {
    const texto = localStorage.getItem(CLAVE_SESION)
    return texto ? JSON.parse(texto) : null
  } catch {
    return null
  }
}

export function guardarSesion(sesion) {
  try {
    localStorage.setItem(CLAVE_SESION, JSON.stringify(sesion))
  } catch {
    // Si el navegador no deja guardar, la sesión dura solo mientras la pestaña esté abierta
  }
}

export function borrarSesion() {
  try {
    localStorage.removeItem(CLAVE_SESION)
  } catch {
    // nada que hacer
  }
}

// ---- Tiempo real ----

// Se suscribe a los cambios de la fila "partida". Devuelve una función para cancelar.
export function suscribirPartida(alCambiar) {
  const canal = supabase
    .channel('partida-' + Math.random().toString(36).slice(2))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'partida' }, (cambio) => {
      alCambiar(cambio.new ? cambio.new.version : null)
    })
    .subscribe()
  return () => {
    supabase.removeChannel(canal)
  }
}

// Pide el estado al montar, cada vez que cambia partida.version (Realtime)
// y cada 3 segundos como respaldo por si Realtime pierde un evento.
export function usarEstado(pedirEstado) {
  const [estado, setEstado] = useState(null)
  const [error, setError] = useState(null)
  const pedirRef = useRef(pedirEstado)
  const numeroPedido = useRef(0)
  const ultimoAplicado = useRef(0)

  pedirRef.current = pedirEstado

  const refrescar = useCallback(async () => {
    numeroPedido.current += 1
    const numero = numeroPedido.current
    try {
      const datos = await pedirRef.current()
      // Si llega una respuesta vieja después de una nueva, se ignora
      if (numero > ultimoAplicado.current) {
        ultimoAplicado.current = numero
        setEstado(datos)
        setError(null)
      }
    } catch (e) {
      setError(e)
    }
  }, [])

  useEffect(() => {
    refrescar()
    const cancelar = suscribirPartida(() => refrescar())
    const intervalo = setInterval(refrescar, 3000)
    return () => {
      cancelar()
      clearInterval(intervalo)
    }
  }, [refrescar])

  return { estado, error, refrescar }
}
