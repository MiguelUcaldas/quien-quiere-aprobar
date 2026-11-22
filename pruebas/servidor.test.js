// Pruebas de la lógica del servidor contra el Supabase local.
// Simulan varios equipos llamando las mismas RPC que usa el navegador.
// Requisito: `supabase start` corriendo y `supabase db reset` aplicado.
import { readFileSync } from 'node:fs'
import { beforeEach, afterAll, describe, expect, it } from 'vitest'
import { esperar, ingresarEquipos, prepararPartida, rpc, rpcFalla, supabase } from './ayudas.js'

// Por defecto se deja tiempo de sobra para responder; las pruebas de vencimiento bajan a 3 s.
const TIEMPOS = { respuesta: 20, votacion: 3, llamada: 2 }
const CORTO = 3
const LETRAS = ['A', 'B', 'C', 'D']

let admin
let equipos

async function estadoAdmin() {
  return rpc('estado_admin', { p_token: admin })
}

async function equipo(id) {
  const ea = await estadoAdmin()
  return ea.equipos.find((e) => e.id === id)
}

async function notasYVidas() {
  const ea = await estadoAdmin()
  const mapa = {}
  for (const e of ea.equipos) mapa[e.id] = { nota: Number(e.nota), vidas: e.vidas, aciertos: e.aciertos }
  return mapa
}

function estadoEquipo(id) {
  return rpc('estado_equipo', { p_token: equipos[id] })
}

function responder(id, opcion) {
  return rpc('responder', { p_token: equipos[id], p_opcion: opcion })
}

async function ajustar(id, vidas, nota) {
  await rpc('admin_ajustar_equipo', { p_token: admin, p_equipo: id, p_vidas: vidas, p_nota: nota })
}

function incorrecta(correcta, salto = 1) {
  return LETRAS[(LETRAS.indexOf(correcta) + salto) % 4]
}

// Sortea un duelo y lanza la pregunta. Devuelve los equipos y la respuesta correcta.
async function nuevoDuelo() {
  await rpc('admin_siguiente_duelo', { p_token: admin })
  await rpc('admin_lanzar_pregunta', { p_token: admin })
  const ea = await estadoAdmin()
  return {
    a: ea.duelo.equipo_a,
    b: ea.duelo.equipo_b,
    correcta: ea.pregunta.correcta,
    nivel: ea.pregunta.nivel,
    duelo: ea.duelo,
  }
}

// Obliga a que el duelo sea entre x e y dejando sin vidas a los demás mientras se sortea.
async function forzarDuelo(x, y) {
  const antes = await notasYVidas()
  for (let i = 1; i <= 9; i++) {
    if (i !== x && i !== y) await ajustar(i, 0, antes[i].nota)
  }
  const d = await nuevoDuelo()
  for (let i = 1; i <= 9; i++) {
    if (i !== x && i !== y) await ajustar(i, antes[i].vidas, antes[i].nota)
  }
  return d
}

async function tiemposCortos(respuesta = CORTO) {
  await rpc('admin_configurar_tiempos', { p_token: admin, p_respuesta: respuesta, p_votacion: TIEMPOS.votacion, p_llamada: TIEMPOS.llamada })
}

async function verificar() {
  return rpc('verificar_tiempos')
}

async function esperarFinDelTiempo(segundos) {
  await esperar(segundos * 1000 + 400)
  await verificar()
}

beforeEach(async () => {
  const preparada = await prepararPartida(TIEMPOS)
  admin = preparada.admin
  equipos = await ingresarEquipos(preparada.equipos)
})

afterAll(async () => {
  // Los tiempos de producción quedan en 60 / 60 / 20
  const token = (await rpc('iniciar_sesion', { p_clave: 'ADMIN' })).token
  await rpc('admin_configurar_tiempos', { p_token: token, p_respuesta: 60, p_votacion: 60, p_llamada: 20 })
  await rpc('admin_nueva_partida', { p_token: token, p_confirmacion: 'REINICIAR' })
  for (let i = 1; i <= 9; i++) await rpc('admin_liberar_sesion', { p_token: token, p_equipo: i })
})

describe('Estructura y seguridad', () => {
  it('esquema.sql y la migración son idénticos', () => {
    const esquema = readFileSync(new URL('../supabase/esquema.sql', import.meta.url), 'utf8')
    const migracion = readFileSync(new URL('../supabase/migrations/20261122000000_esquema.sql', import.meta.url), 'utf8')
    expect(migracion.replace(/\r\n/g, '\n')).toBe(esquema.replace(/\r\n/g, '\n'))
  })

  it('anon no puede leer preguntas ni otras tablas, solo partida', async () => {
    for (const tabla of ['preguntas', 'equipos', 'sesiones', 'duelos', 'respuestas', 'usos_comodin', 'votos_publico', 'historial', 'administrador', 'resultados_guardados']) {
      const { error } = await supabase.from(tabla).select('*').limit(1)
      expect(error, `tabla ${tabla}`).not.toBeNull()
    }
    const { data, error } = await supabase.from('partida').select('*')
    expect(error).toBeNull()
    expect(data).toHaveLength(1)
    expect(Object.keys(data[0])).not.toContain('correcta')
  })

  it('las funciones internas no se pueden llamar desde el navegador', async () => {
    for (const [funcion, parametros] of [
      ['resolver_duelo', { p_duelo: 1 }],
      ['aplicar_cambio', { p_equipo: 1, p_nota: 4, p_vidas: 0, p_aciertos: 0, p_motivo: 'trampa' }],
      ['elegir_pregunta', { p_nivel: 1 }],
      ['guardar_resultados', { p_motivo: 'manual' }],
    ]) {
      const { error } = await supabase.rpc(funcion, parametros)
      expect(error, funcion).not.toBeNull()
    }
  })

  it('un equipo no puede usar funciones de administrador', async () => {
    const mensaje = await rpcFalla('admin_siguiente_duelo', { p_token: equipos[1] })
    expect(mensaje).toMatch(/Sesión no válida/)
  })

  it('(14.14) correcta no aparece en estado_equipo ni estado_pantalla antes de resolver', async () => {
    const d = await nuevoDuelo()
    const voto = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((i) => i !== d.a && i !== d.b)

    const revisar = async () => {
      for (let i = 1; i <= 9; i++) {
        expect(JSON.stringify(await estadoEquipo(i))).not.toMatch(/"correcta"/)
      }
      expect(JSON.stringify(await rpc('estado_pantalla'))).not.toMatch(/"correcta"/)
    }

    await revisar()
    const { opciones_quitadas: quitadas } = await rpc('usar_5050', { p_token: equipos[d.a] })
    await revisar()
    // La única incorrecta que le queda después del 50:50
    const queda = LETRAS.find((l) => l !== d.correcta && !quitadas.includes(l))
    await responder(d.a, queda)
    await revisar()
    await rpc('usar_publico', { p_token: equipos[d.b] })
    await rpc('votar_publico', { p_token: equipos[voto], p_opcion: 'A' })
    await revisar()

    // El admin sí puede verla
    expect((await estadoAdmin()).pregunta.correcta).toBe(d.correcta)

    // Después de resolver ya aparece
    await esperarFinDelTiempo(TIEMPOS.votacion)
    await responder(d.b, d.correcta)
    expect((await rpc('estado_pantalla')).resultado.correcta).toBe(d.correcta)
    expect((await estadoEquipo(d.a)).resultado.correcta).toBe(d.correcta)
  })
})

describe('(14.1) Ingreso y sesiones', () => {
  it('clave correcta, incorrecta, sesión duplicada y liberar sesión', async () => {
    expect(await rpcFalla('iniciar_sesion', { p_clave: 'NO-EXISTE' })).toBe('Clave incorrecta.')
    expect(await rpcFalla('iniciar_sesion', { p_clave: 'EQUIPO1' })).toBe('Este equipo ya está conectado')

    await rpc('admin_liberar_sesion', { p_token: admin, p_equipo: 1 })
    // La clave no distingue mayúsculas y se ignoran los espacios
    const sesion = await rpc('iniciar_sesion', { p_clave: '  equipo1 ' })
    expect(sesion.rol).toBe('equipo')
    expect(sesion.equipo_id).toBe(1)

    // El token viejo ya no sirve
    expect(await rpcFalla('estado_equipo', { p_token: equipos[1] })).toMatch(/Sesión no válida/)
    equipos[1] = sesion.token
    expect((await estadoEquipo(1)).equipo.id).toBe(1)
  })

  it('el administrador entra con su clave y ve el estado', async () => {
    const sesion = await rpc('iniciar_sesion', { p_clave: 'admin' })
    expect(sesion.rol).toBe('admin')
    const ea = await rpc('estado_admin', { p_token: sesion.token })
    expect(ea.equipos).toHaveLength(9)
  })

  it('(14.2) con el mismo token el equipo recupera el mismo estado a mitad de duelo', async () => {
    const d = await nuevoDuelo()
    await rpc('usar_5050', { p_token: equipos[d.a] })
    await responder(d.b, incorrecta(d.correcta))
    const primero = await estadoEquipo(d.a)
    const segundo = await estadoEquipo(d.a)
    expect(segundo).toEqual(primero)
    expect(segundo.en_duelo).toBe(true)
    expect(segundo.opciones_quitadas).toHaveLength(2)
    expect(segundo.rival_fallo).toBe(true)
  })

  it('el latido marca al equipo como conectado', async () => {
    await rpc('latido', { p_token: equipos[4] })
    expect((await equipo(4)).conectado).toBe(true)
  })
})

describe('(14.3) Los 5 casos de la tabla 3.4', () => {
  it('X responde primero y acierta: Y pierde 1 vida, X suma 0.5', async () => {
    const d = await nuevoDuelo()
    const r = await responder(d.a, d.correcta)
    expect(r.es_correcta).toBe(true)
    const n = await notasYVidas()
    expect(n[d.a]).toMatchObject({ nota: 1.5, vidas: 3, aciertos: 1 })
    expect(n[d.b]).toMatchObject({ nota: 1.0, vidas: 2 })
    // El otro ya no puede responder
    expect(await rpcFalla('responder', { p_token: equipos[d.b], p_opcion: d.correcta })).toMatch(/No hay una pregunta abierta/)
    const pantalla = await rpc('estado_pantalla')
    expect(pantalla.estado).toBe('mostrando_resultado')
    expect(pantalla.resultado.desenlace).toBe(`Equipo ${d.a} acierta. Equipo ${d.b} pierde una vida.`)
  })

  it('X falla y Y acierta: X pierde 1 vida, Y suma 0.5 (rebote)', async () => {
    const d = await nuevoDuelo()
    await responder(d.a, incorrecta(d.correcta))
    // No bloquea: el otro equipo ve el aviso y puede responder
    expect((await estadoEquipo(d.b)).rival_fallo).toBe(true)
    expect((await rpc('estado_pantalla')).duelo.equipo_que_fallo).toBe(d.a)
    expect(await rpcFalla('responder', { p_token: equipos[d.a], p_opcion: d.correcta })).toMatch(/ya respondió/)
    await responder(d.b, d.correcta)
    const n = await notasYVidas()
    expect(n[d.a]).toMatchObject({ nota: 1.0, vidas: 2 })
    expect(n[d.b]).toMatchObject({ nota: 1.5, vidas: 3 })
  })

  it('X falla y Y falla: ambos pierden 1 vida', async () => {
    const d = await nuevoDuelo()
    await responder(d.a, incorrecta(d.correcta, 1))
    await responder(d.b, incorrecta(d.correcta, 2))
    const n = await notasYVidas()
    expect(n[d.a]).toMatchObject({ nota: 1.0, vidas: 2 })
    expect(n[d.b]).toMatchObject({ nota: 1.0, vidas: 2 })
    expect((await rpc('estado_pantalla')).estado).toBe('mostrando_resultado')
  })

  it('X falla y Y no responde a tiempo: ambos pierden 1 vida', async () => {
    await tiemposCortos()
    const d = await nuevoDuelo()
    await responder(d.a, incorrecta(d.correcta))
    expect(await verificar()).toBe(false) // todavía no vence
    await esperarFinDelTiempo(CORTO)
    const n = await notasYVidas()
    expect(n[d.a]).toMatchObject({ nota: 1.0, vidas: 2 })
    expect(n[d.b]).toMatchObject({ nota: 1.0, vidas: 2 })
    const pantalla = await rpc('estado_pantalla')
    expect(pantalla.resultado.desenlace).toBe(`Equipo ${d.a} falló y Equipo ${d.b} no respondió. Ambos pierden una vida.`)
  })

  it('nadie responde en el tiempo: ambos pierden 1 vida', async () => {
    await tiemposCortos()
    const d = await nuevoDuelo()
    await esperarFinDelTiempo(CORTO)
    // verificar_tiempos es idempotente: llamarla otra vez no cambia nada
    expect(await verificar()).toBe(false)
    const n = await notasYVidas()
    expect(n[d.a]).toMatchObject({ nota: 1.0, vidas: 2 })
    expect(n[d.b]).toMatchObject({ nota: 1.0, vidas: 2 })
    expect(await rpcFalla('responder', { p_token: equipos[d.a], p_opcion: d.correcta })).toMatch(/No hay una pregunta abierta/)
  })

  it('responder después de que venció el tiempo se rechaza', async () => {
    await tiemposCortos()
    const d = await nuevoDuelo()
    await esperar(CORTO * 1000 + 300)
    expect(await rpcFalla('responder', { p_token: equipos[d.a], p_opcion: d.correcta })).toMatch(/Se acabó el tiempo/)
  })
})

describe('(14.4) Carrera de respuestas', () => {
  it('si los dos aciertan "al mismo tiempo" solo gana uno', async () => {
    for (let ronda = 0; ronda < 3; ronda++) {
      const d = await nuevoDuelo()
      const antes = await notasYVidas()
      const resultados = await Promise.allSettled([responder(d.a, d.correcta), responder(d.b, d.correcta)])
      const ganadores = resultados.filter((r) => r.status === 'fulfilled')
      expect(ganadores).toHaveLength(1)
      const fallido = resultados.find((r) => r.status === 'rejected')
      expect(fallido.reason.message).toMatch(/No hay una pregunta abierta|El duelo ya terminó/)

      const ea = await estadoAdmin()
      const ganador = ea.historial.find((h) => h.tipo === 'duelo_resuelto').detalle.acerto
      const perdedor = ganador === d.a ? d.b : d.a
      const despues = await notasYVidas()
      expect(despues[ganador].nota).toBe(antes[ganador].nota + 0.5)
      expect(despues[perdedor].vidas).toBe(antes[perdedor].vidas - 1)
      expect(despues[perdedor].nota).toBe(antes[perdedor].nota)
      // Las respuestas guardadas: solo una
      expect(ea.respuestas).toHaveLength(1)
    }
  })
})

describe('(14.5) Comodín 50:50', () => {
  it('solo cambia la vista de quien lo usó', async () => {
    const d = await nuevoDuelo()
    const pantallaAntes = await rpc('estado_pantalla')
    const rivalAntes = await estadoEquipo(d.b)

    const r = await rpc('usar_5050', { p_token: equipos[d.a] })
    expect(r.opciones_quitadas).toHaveLength(2)
    expect(r.opciones_quitadas).not.toContain(d.correcta)

    const propio = await estadoEquipo(d.a)
    expect(propio.opciones_quitadas).toEqual(r.opciones_quitadas)
    expect(propio.equipo.usado_5050).toBe(true)

    const rival = await estadoEquipo(d.b)
    expect(rival.opciones_quitadas).toBeNull()
    expect(rival.pregunta).toEqual(rivalAntes.pregunta)

    const pantalla = await rpc('estado_pantalla')
    expect(pantalla.pregunta).toEqual(pantallaAntes.pregunta)
    expect(JSON.stringify(pantalla)).not.toContain('quitadas')

    // No puede elegir una opción quitada ni usarlo dos veces
    expect(await rpcFalla('responder', { p_token: equipos[d.a], p_opcion: r.opciones_quitadas[0] })).toMatch(/50:50/)
    expect(await rpcFalla('usar_5050', { p_token: equipos[d.a] })).toMatch(/Ya usaste el 50:50/)
    // Un equipo que no está en el duelo no puede usarlo
    const otro = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((i) => i !== d.a && i !== d.b)
    expect(await rpcFalla('usar_5050', { p_token: equipos[otro] })).toMatch(/no está en este duelo/)
  })
})

describe('(14.6) Comodín del público', () => {
  it('pausa, votan todos (incluidos eliminados), reanuda y suma a los que acertaron', async () => {
    // Equipos 8 y 9 eliminados antes del sorteo: igual votan
    await ajustar(8, 0, 1.0)
    await ajustar(9, 0, 1.0)
    const d = await nuevoDuelo()
    const votantes = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((i) => i !== d.a && i !== d.b)
    expect(votantes).toContain(8)
    expect(votantes).toContain(9)

    await esperar(500)
    const antesDePausa = await estadoAdmin()
    const restantesAntes = (new Date(antesDePausa.duelo.fin_respuesta) - new Date(antesDePausa.hora)) / 1000

    await rpc('usar_publico', { p_token: equipos[d.a] })
    let ea = await estadoAdmin()
    expect(ea.partida.estado).toBe('votacion_publico')
    expect(ea.duelo.fin_respuesta).toBeNull()
    expect(Number(ea.duelo.segundos_en_pausa)).toBeGreaterThan(0)
    expect(Number(ea.duelo.segundos_en_pausa)).toBeLessThanOrEqual(restantesAntes + 0.05)

    // Durante la votación nadie responde ni usa comodines
    expect(await rpcFalla('responder', { p_token: equipos[d.b], p_opcion: d.correcta })).toMatch(/pausado/)
    expect(await rpcFalla('usar_5050', { p_token: equipos[d.b] })).toMatch(/pausado/)
    expect(await rpcFalla('votar_publico', { p_token: equipos[d.b], p_opcion: 'A' })).toMatch(/no votan/)

    // La pantalla general solo ve la pausa y la cuenta regresiva
    const pantalla = await rpc('estado_pantalla')
    expect(pantalla.estado).toBe('votacion_publico')
    expect(pantalla.votacion.fin_votacion).toBeTruthy()
    expect(JSON.stringify(pantalla)).not.toMatch(/porcentajes|votos/)

    // Esperamos un poco: la pausa no debe consumir tiempo del duelo
    await esperar(1200)

    // Votan: 8 y 9 (eliminados) y dos más aciertan; el resto falla
    const aciertan = [8, 9, votantes.find((v) => v < 8), votantes.filter((v) => v < 8)[1]]
    for (const v of votantes) {
      const opcion = aciertan.includes(v) ? d.correcta : incorrecta(d.correcta)
      await rpc('votar_publico', { p_token: equipos[v], p_opcion: opcion })
    }
    expect(await rpcFalla('votar_publico', { p_token: equipos[votantes[0]], p_opcion: 'A' })).toMatch(/No hay una votación abierta|ya votó/)

    // Con todos los votos se cierra antes y el duelo se reanuda con el tiempo que quedaba
    ea = await estadoAdmin()
    expect(ea.partida.estado).toBe('respondiendo')
    const restantesDespues = (new Date(ea.duelo.fin_respuesta) - new Date(ea.hora)) / 1000
    expect(restantesDespues).toBeGreaterThan(restantesAntes - 0.8)
    expect(restantesDespues).toBeLessThanOrEqual(restantesAntes + 0.05)

    // Solo quien lo pidió ve los porcentajes
    const pidio = await estadoEquipo(d.a)
    expect(pidio.mi_publico.resultado.total).toBe(7)
    const p = pidio.mi_publico.resultado.porcentajes
    expect(Number(p[d.correcta])).toBe(Math.round((100 * 4) / 7))
    expect((await estadoEquipo(d.b)).mi_publico).toBeNull()
    expect(JSON.stringify(await estadoEquipo(votantes[0]))).not.toContain('porcentajes')
    expect(JSON.stringify(await rpc('estado_pantalla'))).not.toContain('porcentajes')

    // Las décimas se suman al resolver, no al votar
    let n = await notasYVidas()
    for (const v of aciertan) expect(n[v].nota).toBe(1.0)

    await responder(d.a, d.correcta)
    n = await notasYVidas()
    for (const v of votantes) {
      expect(n[v].nota, `votante ${v}`).toBe(aciertan.includes(v) ? 1.5 : 1.0)
    }
    expect(n[d.a].nota).toBe(1.5)
    expect(n[d.b].vidas).toBe(2)
    const resultadoVoto = (await estadoEquipo(8)).resultado
    expect(resultadoVoto.votos_correctos).toBe(1)
  })

  it('la votación se cierra sola a los segundos configurados si no votan todos', async () => {
    const d = await nuevoDuelo()
    const votante = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((i) => i !== d.a && i !== d.b)
    await rpc('usar_publico', { p_token: equipos[d.b] })
    await rpc('votar_publico', { p_token: equipos[votante], p_opcion: d.correcta })
    expect(await verificar()).toBe(false)
    await esperarFinDelTiempo(TIEMPOS.votacion)
    const ea = await estadoAdmin()
    expect(ea.partida.estado).toBe('respondiendo')
    expect(ea.duelo.fin_respuesta).not.toBeNull()
    const pidio = await estadoEquipo(d.b)
    expect(pidio.mi_publico.resultado.total).toBe(1)
    expect(Number(pidio.mi_publico.resultado.porcentajes[d.correcta])).toBe(100)
  })
})

describe('(14.7) Llamada a un amigo', () => {
  it('suma segundos, el amigo eliminado responde y si acierta ambos suman 0.5', async () => {
    const d = await forzarDuelo(1, 2)
    await ajustar(7, 0, 1.0) // el amigo está eliminado
    const antes = await estadoAdmin()
    await rpc('usar_llamada', { p_token: equipos[d.a], p_equipo_amigo: 7 })
    const despues = await estadoAdmin()
    const diferencia = (new Date(despues.duelo.fin_respuesta) - new Date(antes.duelo.fin_respuesta)) / 1000
    expect(diferencia).toBeCloseTo(TIEMPOS.llamada, 3)

    // El que llamó no puede responder mientras la llamada está activa
    expect(await rpcFalla('responder', { p_token: equipos[d.a], p_opcion: d.correcta })).toMatch(/llamada está activa/)
    const llamante = await estadoEquipo(d.a)
    expect(llamante.mi_llamada).toMatchObject({ equipo_amigo: 7, estado: 'activo' })

    const amigo = await estadoEquipo(7)
    expect(amigo.como_amigo).toMatchObject({ llamante: d.a, estado: 'activo' })
    expect(amigo.pregunta.opciones).toBeTruthy()
    expect(JSON.stringify(amigo)).not.toMatch(/"correcta"/)

    await responder(7, d.correcta)
    const n = await notasYVidas()
    expect(n[d.a].nota).toBe(1.5)
    expect(n[7].nota).toBe(1.5)
    expect(n[7].vidas).toBe(0)
    expect(n[d.b].vidas).toBe(2)
    expect((await estadoEquipo(7)).resultado.ayuda_correcta).toBe(true)
  })

  it('si el amigo falla hay rebote y el rival puede acertar', async () => {
    const d = await nuevoDuelo()
    const amigo = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((i) => i !== d.a && i !== d.b)
    await rpc('usar_llamada', { p_token: equipos[d.a], p_equipo_amigo: amigo })
    await responder(amigo, incorrecta(d.correcta))
    const ea = await estadoAdmin()
    expect(ea.duelo.equipo_que_fallo).toBe(d.a)
    expect(ea.respuestas[0]).toMatchObject({ equipo_id: d.a, respondida_por: amigo, es_correcta: false })
    expect((await estadoEquipo(d.b)).rival_fallo).toBe(true)
    // El que llamó ya gastó su respuesta
    expect(await rpcFalla('responder', { p_token: equipos[d.a], p_opcion: d.correcta })).toMatch(/ya respondió/)
    await responder(d.b, d.correcta)
    const n = await notasYVidas()
    expect(n[d.a]).toMatchObject({ vidas: 2, nota: 1.0 })
    expect(n[amigo].nota).toBe(1.0)
    expect(n[d.b].nota).toBe(1.5)
  })

  it('el rival sí puede responder mientras la llamada está activa', async () => {
    const d = await nuevoDuelo()
    const amigo = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((i) => i !== d.a && i !== d.b)
    await rpc('usar_llamada', { p_token: equipos[d.a], p_equipo_amigo: amigo })
    await responder(d.b, d.correcta)
    expect(await rpcFalla('responder', { p_token: equipos[amigo], p_opcion: d.correcta })).toMatch(/No hay una pregunta abierta/)
    const n = await notasYVidas()
    expect(n[d.a].vidas).toBe(2)
    expect(n[amigo].nota).toBe(1.0)
  })

  it('si el amigo no responde a tiempo cuenta como que no respondió', async () => {
    await tiemposCortos()
    const d = await nuevoDuelo()
    const amigo = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((i) => i !== d.a && i !== d.b)
    await rpc('usar_llamada', { p_token: equipos[d.a], p_equipo_amigo: amigo })
    await esperarFinDelTiempo(CORTO + TIEMPOS.llamada)
    const n = await notasYVidas()
    expect(n[d.a].vidas).toBe(2)
    expect(n[d.b].vidas).toBe(2)
  })

  it('un equipo no puede ser amigo de dos llamadas a la vez, ni del duelo', async () => {
    const d = await nuevoDuelo()
    const amigo = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((i) => i !== d.a && i !== d.b)
    expect(await rpcFalla('usar_llamada', { p_token: equipos[d.a], p_equipo_amigo: d.b })).toMatch(/no esté en el duelo/)
    await rpc('usar_llamada', { p_token: equipos[d.a], p_equipo_amigo: amigo })
    expect(await rpcFalla('usar_llamada', { p_token: equipos[d.b], p_equipo_amigo: amigo })).toMatch(/ya está ayudando/)
    // La interfaz lo muestra como no disponible
    const lista = (await estadoEquipo(d.b)).equipos
    expect(lista.find((e) => e.id === amigo).disponible).toBe(false)
    // Puede elegir otro
    const otro = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((i) => i !== d.a && i !== d.b && i !== amigo)
    await rpc('usar_llamada', { p_token: equipos[d.b], p_equipo_amigo: otro })
  })

  it('el amigo ve solo las 2 opciones que dejó el 50:50 de quien llama', async () => {
    const d = await nuevoDuelo()
    const amigo = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((i) => i !== d.a && i !== d.b)
    const r = await rpc('usar_5050', { p_token: equipos[d.a] })
    await rpc('usar_llamada', { p_token: equipos[d.a], p_equipo_amigo: amigo })
    const vista = await estadoEquipo(amigo)
    expect(vista.como_amigo.opciones_quitadas).toEqual(r.opciones_quitadas)
    expect(await rpcFalla('responder', { p_token: equipos[amigo], p_opcion: r.opciones_quitadas[0] })).toMatch(/50:50/)
  })
})

describe('(14.8) Los 3 comodines en la misma pregunta', () => {
  it('funciona y después quedan deshabilitados por el resto de la partida', async () => {
    const d = await forzarDuelo(3, 4)
    const votantes = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((i) => i !== d.a && i !== d.b)
    await rpc('usar_5050', { p_token: equipos[d.a] })
    await rpc('usar_publico', { p_token: equipos[d.a] })
    for (const v of votantes) await rpc('votar_publico', { p_token: equipos[v], p_opcion: d.correcta })
    await rpc('usar_llamada', { p_token: equipos[d.a], p_equipo_amigo: votantes[0] })
    const e = (await estadoEquipo(d.a)).equipo
    expect(e).toMatchObject({ usado_5050: true, usado_publico: true, usado_llamada: true })
    await responder(votantes[0], d.correcta)
    const n = await notasYVidas()
    expect(n[d.a].nota).toBe(1.5)
    // El amigo suma por la llamada y por su voto
    expect(n[votantes[0]].nota).toBe(2.0)

    // Siguiente duelo con el mismo equipo: los comodines ya no están
    const d2 = await forzarDuelo(d.a, d.b)
    const quien = d2.a === d.a ? d2.a : d2.b
    expect(await rpcFalla('usar_5050', { p_token: equipos[quien] })).toMatch(/Ya usaste/)
    expect(await rpcFalla('usar_publico', { p_token: equipos[quien] })).toMatch(/Ya usaste/)
    expect(await rpcFalla('usar_llamada', { p_token: equipos[quien], p_equipo_amigo: votantes[1] })).toMatch(/Ya usaste/)
  })
})

describe('(14.9) Topes', () => {
  it('la nota nunca supera 5.0 y las vidas nunca bajan de 0', async () => {
    await ajustar(5, 3, 5.0)
    const d = await forzarDuelo(5, 6)
    await responder(5, d.correcta)
    let n = await notasYVidas()
    expect(n[5].nota).toBe(5.0)

    // Ajuste inválido rechazado
    expect(await rpcFalla('admin_ajustar_equipo', { p_token: admin, p_equipo: 5, p_vidas: -1, p_nota: 2 })).toMatch(/vidas/)
    expect(await rpcFalla('admin_ajustar_equipo', { p_token: admin, p_equipo: 5, p_vidas: 1, p_nota: 5.5 })).toMatch(/nota/)

    // Un equipo con 1 vida que pierde queda en 0, no en -1
    await ajustar(6, 1, 1.0)
    await ajustar(5, 1, 5.0)
    const d2 = await forzarDuelo(5, 6)
    await responder(d2.a, incorrecta(d2.correcta))
    await responder(d2.b, incorrecta(d2.correcta))
    n = await notasYVidas()
    expect(n[5].vidas).toBe(0)
    expect(n[6].vidas).toBe(0)
  })

  it('el ajuste manual queda en el historial', async () => {
    await ajustar(2, 2, 3.5)
    const historial = (await rpc('admin_exportar', { p_token: admin })).historial
    const ajuste = historial.find((h) => h.tipo === 'ajuste_manual')
    expect(ajuste.detalle).toMatchObject({ equipo: 2, vidas_antes: 3, vidas_despues: 2, nota_despues: 3.5 })
  })
})

describe('(14.10) Escalado de dificultad', () => {
  it('sube a 2 cuando todos tienen 2.0 o más, a 3 con 3.0 o más, y nunca baja', async () => {
    for (let i = 1; i <= 9; i++) await ajustar(i, 3, i === 1 ? 1.5 : 2.0)
    let d = await forzarDuelo(2, 3)
    expect(d.nivel).toBe(1)
    await responder(d.a, d.correcta)
    expect((await estadoAdmin()).partida.nivel_actual).toBe(1)

    await ajustar(1, 3, 2.0)
    d = await nuevoDuelo()
    await responder(d.a, d.correcta)
    expect((await estadoAdmin()).partida.nivel_actual).toBe(2)
    d = await nuevoDuelo()
    expect(d.nivel).toBe(2)
    await responder(d.a, d.correcta)

    for (let i = 1; i <= 9; i++) await ajustar(i, 3, 3.0)
    d = await nuevoDuelo()
    await responder(d.b, d.correcta)
    expect((await estadoAdmin()).partida.nivel_actual).toBe(3)
    d = await nuevoDuelo()
    expect(d.nivel).toBe(3)

    // Aunque alguien baje de nota, el nivel no baja
    await ajustar(9, 3, 1.0)
    await responder(d.a, d.correcta)
    expect((await estadoAdmin()).partida.nivel_actual).toBe(3)
  })

  it('si se acaban las preguntas del nivel actual usa el nivel más cercano', async () => {
    const totalNivel1 = (await estadoAdmin()).preguntas.total['1']
    const niveles = []
    for (let i = 0; i < totalNivel1 + 3; i++) {
      for (let j = 1; j <= 9; j++) await ajustar(j, 3, 1.0)
      const d = await nuevoDuelo()
      niveles.push(d.nivel)
      await responder(d.a, d.correcta)
    }
    expect(niveles.slice(0, totalNivel1).every((n) => n === 1)).toBe(true)
    expect(niveles.slice(totalNivel1).every((n) => n === 2)).toBe(true)
  })
})

describe('(14.11) Fin de partida', () => {
  it('ganador único', async () => {
    for (let i = 1; i <= 9; i++) await ajustar(i, i <= 2 ? 1 : 0, 1.0)
    const d = await nuevoDuelo()
    await responder(d.a, d.correcta)
    const pantalla = await rpc('estado_pantalla')
    expect(pantalla.estado).toBe('finalizada')
    expect(pantalla.ganador).toBe(d.a)
    const ea = await estadoAdmin()
    expect(ea.copias[0].motivo).toBe('finalizada')
    expect(await rpcFalla('admin_siguiente_duelo', { p_token: admin })).toMatch(/Solo puedes sortear/)
  })

  it('empate cuando los dos últimos caen a la vez', async () => {
    await tiemposCortos()
    for (let i = 1; i <= 9; i++) await ajustar(i, i <= 2 ? 1 : 0, 1.0)
    await nuevoDuelo()
    await esperarFinDelTiempo(CORTO)
    const pantalla = await rpc('estado_pantalla')
    expect(pantalla.estado).toBe('finalizada')
    expect(pantalla.ganador).toBeNull()
    expect([...pantalla.empate_entre].sort()).toEqual([1, 2])
  })

  it('finalización manual en cualquier momento, con las notas que haya', async () => {
    const d = await nuevoDuelo()
    await responder(d.a, d.correcta)
    await rpc('admin_siguiente_duelo', { p_token: admin })
    await rpc('admin_finalizar', { p_token: admin })
    const pantalla = await rpc('estado_pantalla')
    expect(pantalla.estado).toBe('finalizada')
    expect(pantalla.ganador).toBeNull()
    expect(pantalla.empate_entre).toBeNull()
    const vista = await estadoEquipo(d.a)
    expect(vista.partida.estado).toBe('finalizada')
    expect(Number(vista.equipo.nota)).toBe(1.5)
    expect(await rpcFalla('admin_finalizar', { p_token: admin })).toMatch(/ya está finalizada/)
    // Exportar sigue funcionando después de finalizar
    const exportado = await rpc('admin_exportar', { p_token: admin })
    expect(exportado.notas).toHaveLength(9)
  })
})

describe('(14.12 y 14.13) Exportación y nueva partida', () => {
  it('admin_exportar entrega las columnas de las notas', async () => {
    const d = await nuevoDuelo()
    await responder(d.a, d.correcta)
    const { notas } = await rpc('admin_exportar', { p_token: admin })
    expect(notas).toHaveLength(9)
    expect(Object.keys(notas[0]).sort()).toEqual(['aciertos', 'equipo', 'estado', 'nota', 'vidas'])
    expect(notas.find((n) => n.equipo === `Equipo ${d.a}`)).toMatchObject({ nota: 1.5, estado: 'Vivo' })
  })

  it('sin REINICIAR no hace nada; con REINICIAR guarda las notas antes de borrarlas', async () => {
    const d = await nuevoDuelo()
    await responder(d.a, d.correcta)
    const copiasAntes = (await estadoAdmin()).copias.length

    expect(await rpcFalla('admin_nueva_partida', { p_token: admin, p_confirmacion: 'reiniciar' })).toMatch(/REINICIAR/)
    expect(await rpcFalla('admin_nueva_partida', { p_token: admin, p_confirmacion: '' })).toMatch(/REINICIAR/)
    let n = await notasYVidas()
    expect(n[d.a].nota).toBe(1.5)
    expect((await estadoAdmin()).copias.length).toBe(copiasAntes)

    await rpc('admin_nueva_partida', { p_token: admin, p_confirmacion: 'REINICIAR' })
    const ea = await estadoAdmin()
    expect(ea.copias[0].motivo).toBe('antes_de_reiniciar')
    expect(ea.copias[0].equipos.find((e) => e.equipo === d.a).nota).toBe(1.5)
    n = await notasYVidas()
    expect(n[d.a]).toMatchObject({ nota: 1.0, vidas: 3, aciertos: 0 })
    expect(ea.partida.estado).toBe('sin_iniciar')
    expect(ea.preguntas.disponibles['1']).toBe(ea.preguntas.total['1'])
  })
})

describe('Carga de preguntas', () => {
  it('valida cada pregunta, inserta las válidas y actualiza las existentes', async () => {
    const datos = {
      preguntas: [
        {
          id: 'PRUEBA-001',
          nivel: 1,
          area: 'Comunicaciones',
          enunciado: '¿Pregunta de prueba?',
          opciones: { A: 'Uno', B: 'Dos', C: 'Tres', D: 'Cuatro' },
          correcta: 'D',
          explicacion: 'Explicación corta.',
        },
        {
          id: 'PRUEBA-002',
          nivel: 4,
          area: 'Cocina',
          enunciado: '',
          opciones: { A: 'Uno', B: 'Dos', C: '' },
          correcta: 'E',
          explicacion: '',
        },
        {
          id: 'PRUEBA-001',
          nivel: 2,
          area: 'Riesgos',
          enunciado: 'Repetida',
          opciones: { A: 'Uno', B: 'Dos', C: 'Tres', D: 'Cuatro' },
          correcta: 'A',
          explicacion: 'x',
        },
        {
          id: 'PRUEBA-003',
          nivel: 3,
          area: 'interesados',
          enunciado: 'Larga',
          opciones: { A: 'Uno', B: 'Dos', C: 'Tres', D: 'Cuatro' },
          correcta: 'a',
          explicacion: 'x'.repeat(400),
        },
      ],
    }
    const r = await rpc('admin_cargar_preguntas', { p_token: admin, p_datos: datos })
    expect(r.cargadas).toBe(1)
    expect(r.por_nivel).toEqual({ 1: 1, 2: 0, 3: 0 })
    expect(r.por_area).toEqual({ Comunicaciones: 1 })
    expect(r.errores).toHaveLength(3)
    expect(r.errores[0].indice).toBe(2)
    expect(r.errores[0].errores.length).toBeGreaterThanOrEqual(5)
    expect(r.errores[1].errores.join(' ')).toMatch(/repetido/)
    expect(r.errores[2].errores.join(' ')).toMatch(/muy larga/)

    // Actualiza si el id ya existe
    datos.preguntas[0].enunciado = '¿Pregunta de prueba actualizada?'
    const r2 = await rpc('admin_cargar_preguntas', { p_token: admin, p_datos: { preguntas: [datos.preguntas[0]] } })
    expect(r2.cargadas).toBe(1)
    const total = (await estadoAdmin()).preguntas.total
    expect(total['1']).toBeGreaterThanOrEqual(11)

    expect(await rpcFalla('admin_cargar_preguntas', { p_token: admin, p_datos: { otra: 1 } })).toMatch(/preguntas/)
    expect(await rpcFalla('admin_cargar_preguntas', { p_token: equipos[1], p_datos: datos })).toMatch(/Sesión no válida/)
  })
})

describe('Partida completa simulada', () => {
  it('9 equipos responden al azar de principio a fin y todo cuadra con el historial', async () => {
    let azar = 20261122
    const aleatorio = () => {
      azar = (azar * 1103515245 + 12345) % 2147483648
      return azar / 2147483648
    }

    await tiemposCortos(5)
    let duelos = 0
    let estado = (await estadoAdmin()).partida.estado
    while (estado !== 'finalizada' && duelos < 60) {
      const d = await nuevoDuelo()
      duelos += 1
      const [primero, segundo] = aleatorio() < 0.5 ? [d.a, d.b] : [d.b, d.a]
      const votantes = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((i) => i !== d.a && i !== d.b)
      const elegir = (probabilidad) => (aleatorio() < probabilidad ? d.correcta : incorrecta(d.correcta, 1 + Math.floor(aleatorio() * 3)))

      // A veces usan comodines (si les quedan)
      const vistaPrimero = await estadoEquipo(primero)
      if (!vistaPrimero.equipo.usado_5050 && aleatorio() < 0.3) {
        await rpc('usar_5050', { p_token: equipos[primero] })
      }
      if (!vistaPrimero.equipo.usado_publico && aleatorio() < 0.25) {
        await rpc('usar_publico', { p_token: equipos[primero] })
        for (const v of votantes) {
          await rpc('votar_publico', { p_token: equipos[v], p_opcion: elegir(0.6) })
        }
      }

      let usaLlamada = false
      if (!vistaPrimero.equipo.usado_llamada && aleatorio() < 0.2) {
        await rpc('usar_llamada', { p_token: equipos[primero], p_equipo_amigo: votantes[Math.floor(aleatorio() * votantes.length)] })
        usaLlamada = true
      }

      const responderSeguro = async (equipoQueResponde, quien, opcion) => {
        const quitadas = (await estadoEquipo(equipoQueResponde)).opciones_quitadas || []
        const opcionFinal = quitadas.includes(opcion) ? d.correcta : opcion
        try {
          await responder(quien, opcionFinal)
        } catch (e) {
          if (!/No hay una pregunta abierta|El duelo ya terminó|Se acabó el tiempo/.test(e.message)) throw e
        }
      }

      const decision = aleatorio()
      if (decision < 0.9) {
        if (usaLlamada) {
          const amigo = (await estadoEquipo(primero)).mi_llamada.equipo_amigo
          await responderSeguro(primero, amigo, elegir(0.5))
        } else {
          await responderSeguro(primero, primero, elegir(0.5))
        }
        if ((await estadoAdmin()).partida.estado === 'respondiendo' && aleatorio() < 0.85) {
          await responderSeguro(segundo, segundo, elegir(0.5))
        }
      }
      if ((await estadoAdmin()).partida.estado === 'respondiendo') {
        await esperarFinDelTiempo(Math.max(0, (new Date((await estadoAdmin()).duelo.fin_respuesta) - Date.now()) / 1000))
        for (let intento = 0; intento < 10 && (await estadoAdmin()).partida.estado === 'respondiendo'; intento++) {
          await esperar(500)
          await verificar()
        }
      }
      estado = (await estadoAdmin()).partida.estado
    }

    if (estado !== 'finalizada') await rpc('admin_finalizar', { p_token: admin })

    // Reconstruimos notas y vidas a partir del historial
    const { historial, notas } = await rpc('admin_exportar', { p_token: admin })
    const reconstruido = {}
    for (let i = 1; i <= 9; i++) reconstruido[i] = { nota: 1.0, vidas: 3, aciertos: 0 }
    for (const h of historial) {
      if (h.tipo === 'duelo_resuelto') {
        for (const c of h.detalle.cambios) {
          const r = reconstruido[c.equipo]
          expect(Number(c.nota_antes)).toBe(r.nota)
          expect(c.vidas_antes).toBe(r.vidas)
          r.nota = Number(c.nota_despues)
          r.vidas = c.vidas_despues
          r.aciertos = c.aciertos_despues
          expect(r.nota).toBeLessThanOrEqual(5.0)
          expect(r.vidas).toBeGreaterThanOrEqual(0)
        }
      }
      if (h.tipo === 'ajuste_manual') {
        reconstruido[h.detalle.equipo].nota = Number(h.detalle.nota_despues)
        reconstruido[h.detalle.equipo].vidas = h.detalle.vidas_despues
      }
    }
    const final = await notasYVidas()
    for (let i = 1; i <= 9; i++) {
      expect(final[i], `equipo ${i}`).toEqual(reconstruido[i])
      // Sin ajustes manuales, nota = 1.0 + 0.5 por cada acierto (con tope de 5.0)
      expect(final[i].nota).toBe(Math.min(5, 1 + 0.5 * final[i].aciertos))
      expect(notas.find((n) => n.equipo === `Equipo ${i}`).nota).toBe(final[i].nota)
    }

    const pantalla = await rpc('estado_pantalla')
    expect(pantalla.estado).toBe('finalizada')
    const vivos = Object.values(final).filter((e) => e.vidas > 0).length
    if (pantalla.ganador) expect(vivos).toBe(1)
    if (pantalla.empate_entre) expect(vivos).toBe(0)
    expect(historial.filter((h) => h.tipo === 'duelo_resuelto').length).toBe(duelos)
  }, 600000)
})
