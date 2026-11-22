// Utilidades compartidas por las pruebas del servidor y las de punta a punta.
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

export function leerEnv() {
  const variables = {}
  const texto = readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
  for (const linea of texto.split(/\r?\n/)) {
    const coincidencia = linea.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/)
    if (coincidencia) variables[coincidencia[1]] = coincidencia[2]
  }
  return variables
}

const env = leerEnv()
export const supabase = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})

export async function rpc(funcion, parametros = {}) {
  const { data, error } = await supabase.rpc(funcion, parametros)
  if (error) throw new Error(error.message)
  return data
}

// Llama una RPC que debe fallar y devuelve el mensaje de error.
export async function rpcFalla(funcion, parametros = {}) {
  const { error } = await supabase.rpc(funcion, parametros)
  if (!error) throw new Error(`Se esperaba que ${funcion} fallara y no falló`)
  return error.message
}

export const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms))

// Deja la partida limpia, con tiempos cortos y los 9 equipos con sesión nueva.
export async function prepararPartida(tiempos = { respuesta: 3, votacion: 3, llamada: 2 }) {
  const admin = (await rpc('iniciar_sesion', { p_clave: 'ADMIN' })).token
  await rpc('admin_configurar_tiempos', {
    p_token: admin,
    p_respuesta: tiempos.respuesta,
    p_votacion: tiempos.votacion,
    p_llamada: tiempos.llamada,
  })
  await rpc('admin_nueva_partida', { p_token: admin, p_confirmacion: 'REINICIAR' })
  const equipos = {}
  for (let i = 1; i <= 9; i++) {
    await rpc('admin_liberar_sesion', { p_token: admin, p_equipo: i })
  }
  return { admin, equipos }
}

export async function ingresarEquipos(equipos, ids = [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
  await Promise.all(
    ids.map(async (i) => {
      equipos[i] = (await rpc('iniciar_sesion', { p_clave: 'EQUIPO' + i })).token
    }),
  )
  return equipos
}
