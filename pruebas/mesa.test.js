// Pruebas del MODO MESA contra el Supabase local (npm run reiniciar-base antes).
// Cada persona juega sola: 6 preguntas, 3 vidas, nota desde 2.0 (+0.5 por acierto).
import { beforeAll, afterAll, describe, expect, it } from 'vitest'
import { correctaDe, esperar, olvidarCorrectas, rpc, rpcFalla, tokenAdmin } from './ayudas.js'
import { csvMesaPorPersona } from '../src/csv.js'

const LETRAS = ['A', 'B', 'C', 'D']
let admin

const iniciar = (nombre, equipo) => rpc('mesa_iniciar', { p_nombre: nombre, p_equipo: equipo })
const responder = (id, opcion) => rpc('mesa_responder', { p_id: id, p_opcion: opcion })
const siguiente = (id) => rpc('mesa_siguiente', { p_id: id })
const estado = (id) => rpc('mesa_estado', { p_id: id })

async function incorrectaDe(vista) {
  const correcta = await correctaDe(vista.pregunta.enunciado)
  const quitadas = vista.pregunta.opciones_quitadas || []
  return LETRAS.find((l) => l !== correcta && !quitadas.includes(l))
}

// Juega una partida completa. "plan" es una lista de true (acertar) / false (fallar).
// Devuelve la vista final y los enunciados que salieron.
async function jugar(nombre, equipo, plan) {
  let vista = await iniciar(nombre, equipo)
  const enunciados = []
  for (const acertar of plan) {
    if (vista.fase === 'terminada') break
    expect(vista.fase).toBe('pregunta')
    enunciados.push(vista.pregunta.enunciado)
    const opcion = acertar ? await correctaDe(vista.pregunta.enunciado) : await incorrectaDe(vista)
    vista = await responder(vista.id, opcion)
    expect(vista.fase).toBe('resultado')
    expect(vista.resultado.acerto).toBe(acertar)
    vista = await siguiente(vista.id)
  }
  return { vista, enunciados }
}

beforeAll(async () => {
  olvidarCorrectas()
  admin = await tokenAdmin()
  await rpc('admin_mesa_configurar_tiempo', { p_token: admin, p_segundos: 60 })
  await rpc('admin_mesa_borrar_todo', { p_token: admin, p_confirmacion: 'BORRAR' })
})

afterAll(async () => {
  await rpc('admin_mesa_configurar_tiempo', { p_token: admin, p_segundos: 60 })
})

describe('Modo mesa: registro y reglas básicas', () => {
  it('valida el nombre y el equipo', async () => {
    expect(await rpcFalla('mesa_iniciar', { p_nombre: '  ', p_equipo: 1 })).toBe('Escribe tu nombre completo.')
    expect(await rpcFalla('mesa_iniciar', { p_nombre: 'Ana Pérez', p_equipo: 11 })).toMatch(/Elige tu equipo/)
    expect(await rpcFalla('mesa_iniciar', { p_nombre: 'Ana Pérez', p_equipo: null })).toMatch(/Elige tu equipo/)
  })

  it('empieza con 3 vidas, nota 2.0, pregunta 1 de 6 y sin la respuesta correcta', async () => {
    const vista = await iniciar('Ana Pérez', 1)
    expect(vista).toMatchObject({ vidas: 3, nota: 2, aciertos: 0, fase: 'pregunta', estado: 'jugando', total_preguntas: 6 })
    expect(vista.pregunta.numero).toBe(1)
    expect(vista.pregunta.nivel).toBe(1)
    expect(vista.resultado).toBeNull()
    expect(JSON.stringify(vista)).not.toMatch(/"correcta"/)
    expect(JSON.stringify(vista)).not.toMatch(/explicacion/)
  })

  it('el navegador no puede leer partidas_mesa directamente', async () => {
    const { supabase } = await import('./ayudas.js')
    const { data, error } = await supabase.from('partidas_mesa').select('*')
    expect(data).toBeNull()
    expect(error.message).toMatch(/permission denied/)
  })

  it('las funciones del panel exigen la sesión del administrador', async () => {
    const falso = '00000000-0000-0000-0000-000000000000'
    expect(await rpcFalla('admin_mesa_listar', { p_token: falso })).toMatch(/Sesión no válida/)
    expect(await rpcFalla('admin_mesa_exportar', { p_token: falso })).toMatch(/Sesión no válida/)
  })
})

describe('Modo mesa: partidas', () => {
  it('partida ganada: 6 de 6 = 5.0, con 5 preguntas de nivel 1 y la última de nivel 2, sin repetir', async () => {
    let vista = await iniciar('Ganadora Total', 4)
    const niveles = []
    const enunciados = new Set()
    for (let i = 1; i <= 6; i++) {
      expect(vista.pregunta.numero).toBe(i)
      niveles.push(vista.pregunta.nivel)
      enunciados.add(vista.pregunta.enunciado)
      vista = await responder(vista.id, await correctaDe(vista.pregunta.enunciado))
      expect(vista.resultado.acerto).toBe(true)
      expect(vista.resultado.correcta).toMatch(/^[ABCD]$/)
      expect(vista.resultado.explicacion.length).toBeGreaterThan(0)
      expect(Number(vista.nota)).toBe(2 + 0.5 * i)
      if (i < 6) vista = await siguiente(vista.id)
    }
    expect(vista.estado).toBe('terminada')
    expect(vista.fase).toBe('resultado')
    vista = await siguiente(vista.id)
    expect(vista).toMatchObject({ fase: 'terminada', aciertos: 6, vidas: 3, preguntas_respondidas: 6 })
    expect(Number(vista.nota)).toBe(5)
    expect(niveles).toEqual([1, 1, 1, 1, 1, 2])
    expect(enunciados.size).toBe(6)
    // Ya terminada no acepta más respuestas
    expect(await rpcFalla('mesa_responder', { p_id: vista.id, p_opcion: 'A' })).toMatch(/ya fue respondida/)
  })

  it('partida perdida: 3 errores seguidos terminan la partida con 2.0', async () => {
    const { vista } = await jugar('Perdedor Uno', 5, [false, false, false, true, true, true])
    expect(vista).toMatchObject({ fase: 'terminada', estado: 'terminada', vidas: 0, aciertos: 0, preguntas_respondidas: 3 })
    expect(Number(vista.nota)).toBe(2)
  })

  it('mezcla de aciertos y errores: 4 aciertos y 2 errores = 4.0 con 1 vida', async () => {
    const { vista } = await jugar('Mixto Dos', 6, [true, false, true, true, false, true])
    expect(vista).toMatchObject({ fase: 'terminada', vidas: 1, aciertos: 4, preguntas_respondidas: 6 })
    expect(Number(vista.nota)).toBe(4)
  })

  it('tiempo agotado: lo valida el servidor y quita una vida', async () => {
    await rpc('admin_mesa_configurar_tiempo', { p_token: admin, p_segundos: 2 })
    try {
      let vista = await iniciar('Lento Tres', 7)
      // Antes de tiempo, el aviso de "se acabó el tiempo" se rechaza
      expect(await rpcFalla('mesa_responder', { p_id: vista.id, p_opcion: null })).toMatch(/Todavía queda tiempo/)
      await esperar(2200)
      vista = await responder(vista.id, null)
      expect(vista.resultado).toMatchObject({ acerto: false, tiempo_agotado: true, opcion: null })
      expect(vista.vidas).toBe(2)

      // Responder la correcta cuando ya pasó el tiempo (más la gracia de 2 s) cuenta como error
      vista = await siguiente(vista.id)
      const correcta = await correctaDe(vista.pregunta.enunciado)
      await esperar(4300)
      vista = await responder(vista.id, correcta)
      expect(vista.resultado).toMatchObject({ acerto: false, tiempo_agotado: true })
      expect(vista.vidas).toBe(1)

      // Si nadie avisa (celular apagado), mesa_estado aplica el tiempo agotado al volver
      vista = await siguiente(vista.id)
      await esperar(4300)
      vista = await estado(vista.id)
      expect(vista).toMatchObject({ fase: 'resultado', estado: 'terminada', vidas: 0 })
      expect(vista.resultado.tiempo_agotado).toBe(true)
    } finally {
      await rpc('admin_mesa_configurar_tiempo', { p_token: admin, p_segundos: 60 })
    }
  })

  it('50:50 quita dos opciones incorrectas, solo se usa una vez y no deja responder una quitada', async () => {
    let vista = await iniciar('Comodín Cuatro', 8)
    const correcta = await correctaDe(vista.pregunta.enunciado)
    vista = await rpc('mesa_usar_5050', { p_id: vista.id })
    const quitadas = vista.pregunta.opciones_quitadas
    expect(quitadas).toHaveLength(2)
    expect(quitadas).not.toContain(correcta)
    expect(vista.usado_5050).toBe(true)
    expect(JSON.stringify(vista)).not.toMatch(/"correcta"/)
    expect(await rpcFalla('mesa_usar_5050', { p_id: vista.id })).toMatch(/Ya usaste el 50:50/)
    expect(await rpcFalla('mesa_responder', { p_id: vista.id, p_opcion: quitadas[0] })).toMatch(/eliminada por el 50:50/)
    vista = await responder(vista.id, correcta)
    expect(vista.resultado.acerto).toBe(true)
    // En la siguiente pregunta no quedan opciones quitadas
    vista = await siguiente(vista.id)
    expect(vista.pregunta.opciones_quitadas).toEqual([])
    expect(await rpcFalla('mesa_usar_5050', { p_id: vista.id })).toMatch(/Ya usaste el 50:50/)
  })

  it('cambiar pregunta: otra del mismo nivel, sin perder vida, reloj nuevo y una sola vez', async () => {
    let vista = await iniciar('Cambio Cinco', 9)
    const antes = vista.pregunta
    await esperar(1100)
    vista = await rpc('mesa_cambiar_pregunta', { p_id: vista.id })
    expect(vista.pregunta.enunciado).not.toBe(antes.enunciado)
    expect(vista.pregunta.nivel).toBe(antes.nivel)
    expect(vista.pregunta.numero).toBe(1)
    expect(vista.vidas).toBe(3)
    expect(vista.usado_cambio).toBe(true)
    expect(new Date(vista.pregunta.inicio).getTime()).toBeGreaterThan(new Date(antes.inicio).getTime())
    expect(await rpcFalla('mesa_cambiar_pregunta', { p_id: vista.id })).toMatch(/Ya cambiaste/)

    // La pregunta cambiada no vuelve a salir en el resto de la partida
    const vistos = [antes.enunciado]
    for (let i = 0; i < 6 && vista.fase !== 'terminada'; i++) {
      vistos.push(vista.pregunta.enunciado)
      vista = await responder(vista.id, await correctaDe(vista.pregunta.enunciado))
      vista = await siguiente(vista.id)
    }
    expect(new Set(vistos).size).toBe(vistos.length)
    expect(vista).toMatchObject({ fase: 'terminada', aciertos: 6 })
  })

  it('recarga a mitad de partida: mesa_estado devuelve exactamente donde iba', async () => {
    let vista = await iniciar('Recarga Seis', 10)
    vista = await responder(vista.id, await correctaDe(vista.pregunta.enunciado))
    vista = await siguiente(vista.id)
    vista = await responder(vista.id, await incorrectaDe(vista))
    // "Recarga" mostrando el resultado
    const recargadaResultado = await estado(vista.id)
    expect(recargadaResultado).toEqual(vista)
    expect(recargadaResultado.fase).toBe('resultado')
    vista = await siguiente(vista.id)
    // "Recarga" con la pregunta 3 en juego: misma pregunta y mismo reloj
    const recargada = await estado(vista.id)
    expect(recargada.pregunta.enunciado).toBe(vista.pregunta.enunciado)
    expect(recargada.pregunta.inicio).toBe(vista.pregunta.inicio)
    expect(recargada).toMatchObject({ fase: 'pregunta', vidas: 2, aciertos: 1, preguntas_respondidas: 2 })
    expect(recargada.pregunta.numero).toBe(3)
    // Una partida que no existe se rechaza
    expect(await rpcFalla('mesa_estado', { p_id: '00000000-0000-0000-0000-000000000000' })).toMatch(/Partida no encontrada/)
  })

  it('20 partidas simultáneas con Promise.all no mezclan datos', async () => {
    // Cada jugador i acierta las primeras (i % 7) preguntas y falla las demás
    const jugadores = Array.from({ length: 20 }, (_, i) => ({
      nombre: `Simultáneo ${String(i + 1).padStart(2, '0')}`,
      equipo: (i % 10) + 1,
      aciertos: i % 7,
    }))
    const resultados = await Promise.all(
      jugadores.map((j) => jugar(j.nombre, j.equipo, Array.from({ length: 6 }, (_, k) => k < j.aciertos))),
    )
    resultados.forEach(({ vista, enunciados }, i) => {
      const j = jugadores[i]
      const errores = Math.min(3, 6 - j.aciertos)
      expect(vista.nombre).toBe(j.nombre)
      expect(vista.equipo).toBe(j.equipo)
      expect(vista.fase).toBe('terminada')
      expect(vista.aciertos).toBe(j.aciertos)
      expect(vista.vidas).toBe(3 - errores)
      expect(Number(vista.nota)).toBe(2 + 0.5 * j.aciertos)
      expect(new Set(enunciados).size).toBe(enunciados.length)
    })
    const ids = new Set(resultados.map((r) => r.vista.id))
    expect(ids.size).toBe(20)
  })
})

describe('Modo mesa: panel y CSV para el profesor', () => {
  it('agrupa por nombre normalizado + equipo, toma la mejor nota y ordena por equipo y nombre', async () => {
    await rpc('admin_mesa_borrar_todo', { p_token: admin, p_confirmacion: 'BORRAR' })
    // Misma persona escrita de 3 formas (equipo 2): notas 3.0, 4.5 y 2.0
    await jugar('María José Pérez', 2, [true, true, false, false, false])
    await jugar('  maria   jose PEREZ ', 2, [true, true, true, true, true, false])
    await jugar('MARÍA JOSÉ PÉREZ', 2, [false, false, false])
    // Mismo nombre en otro equipo: es otra persona
    await jugar('María José Pérez', 3, [true, false, false, false])
    // Otras personas para revisar el orden
    await jugar('Zoe Álvarez', 1, [true, true, true, true, true, true])
    await jugar('Andrés Ruiz', 2, [false, false, false])
    // Una partida sin terminar también cuenta como intento
    await iniciar('Bruno Díaz', 1)

    const exportado = await rpc('admin_mesa_exportar', { p_token: admin })
    const filas = exportado.por_persona.map((p) => [p.equipo, p.nombre, Number(p.mejor_nota), p.intentos])
    expect(filas).toEqual([
      [1, 'Bruno Díaz', 2, 1],
      [1, 'Zoe Álvarez', 5, 1],
      [2, 'Andrés Ruiz', 2, 1],
      [2, 'MARÍA JOSÉ PÉREZ', 4.5, 3],
      [3, 'María José Pérez', 2.5, 1],
    ])
    expect(exportado.intentos).toHaveLength(7)

    const csv = csvMesaPorPersona(exportado.por_persona)
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    const lineas = csv.slice(1).trim().split('\r\n')
    expect(lineas).toEqual([
      'equipo;nombre;mejor_nota;intentos',
      '1;Bruno Díaz;2,0;1',
      '1;Zoe Álvarez;5,0;1',
      '2;Andrés Ruiz;2,0;1',
      '2;MARÍA JOSÉ PÉREZ;4,5;3',
      '3;María José Pérez;2,5;1',
    ])

    const lista = await rpc('admin_mesa_listar', { p_token: admin })
    expect(lista.resumen).toMatchObject({ personas: 5, partidas: 7, terminadas: 6 })
    // Promedio de las terminadas: (3.0 + 4.5 + 2.0 + 2.5 + 5.0 + 2.0) / 6 = 3.17
    expect(Number(lista.resumen.nota_promedio)).toBeCloseTo(3.17, 2)
    expect(lista.partidas).toHaveLength(7)
    expect(Object.keys(lista.partidas[0])).toEqual(
      expect.arrayContaining(['nombre', 'equipo', 'nota', 'aciertos', 'estado', 'creada']),
    )
  })

  it('borrar una partida no afecta a las demás', async () => {
    await rpc('admin_mesa_borrar_todo', { p_token: admin, p_confirmacion: 'BORRAR' })
    const a = (await jugar('Borrar Uno', 1, [true, true, true, true, true, true])).vista
    const b = await iniciar('Borrar Dos', 2)
    const c = (await jugar('Borrar Tres', 3, [false, false, false])).vista

    const r = await rpc('mesa_borrar_partida', { p_token: admin, p_id: b.id })
    expect(r).toMatchObject({ ok: true, id: b.id, nombre: 'Borrar Dos' })

    const lista = await rpc('admin_mesa_listar', { p_token: admin })
    expect(lista.partidas.map((p) => p.nombre).sort()).toEqual(['Borrar Tres', 'Borrar Uno'])
    expect(lista.resumen).toMatchObject({ partidas: 2, personas: 2 })
    // Las otras partidas siguen intactas y jugables por su dueño
    expect(await estado(a.id)).toEqual(a)
    expect(await estado(c.id)).toEqual(c)
    // La borrada ya no existe para el celular ni se puede borrar dos veces
    expect(await rpcFalla('mesa_estado', { p_id: b.id })).toMatch(/Partida no encontrada/)
    expect(await rpcFalla('mesa_borrar_partida', { p_token: admin, p_id: b.id })).toMatch(/ya no existe/)
  })

  it('un token que no es de administrador no puede borrar una partida', async () => {
    const vista = await iniciar('No Borrable', 4)
    // Token de un equipo del modo duelos (sesión real, pero no de admin)
    await rpc('admin_liberar_sesion', { p_token: admin, p_equipo: 3 })
    const equipo = (await rpc('iniciar_sesion', { p_clave: 'EQUIPO3' })).token
    try {
      expect(await rpcFalla('mesa_borrar_partida', { p_token: equipo, p_id: vista.id })).toMatch(/Sesión no válida/)
      // Token inventado, y el id de la propia partida usado como token
      expect(
        await rpcFalla('mesa_borrar_partida', { p_token: '00000000-0000-0000-0000-000000000000', p_id: vista.id }),
      ).toMatch(/Sesión no válida/)
      expect(await rpcFalla('mesa_borrar_partida', { p_token: vista.id, p_id: vista.id })).toMatch(/Sesión no válida/)
      // Sigue existiendo
      expect((await estado(vista.id)).nombre).toBe('No Borrable')
    } finally {
      await rpc('admin_liberar_sesion', { p_token: admin, p_equipo: 3 })
    }
  })

  it('borrar todo exige escribir BORRAR', async () => {
    expect(await rpcFalla('admin_mesa_borrar_todo', { p_token: admin, p_confirmacion: 'borrar' })).toMatch(/escribe BORRAR/)
    const r = await rpc('admin_mesa_borrar_todo', { p_token: admin, p_confirmacion: 'BORRAR' })
    expect(r.borradas).toBeGreaterThan(0)
    expect((await rpc('admin_mesa_listar', { p_token: admin })).resumen.partidas).toBe(0)
  })
})
