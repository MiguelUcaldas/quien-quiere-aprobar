// Pruebas de punta a punta: varios navegadores a la vez (pantalla general,
// administrador y los 9 equipos) contra el Supabase local.
import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { prepararPartida, rpc } from '../ayudas.js'

const CAPTURAS = 'pruebas/capturas/'
const LETRAS = ['A', 'B', 'C', 'D']
const CELULAR = { width: 390, height: 844 }

let adminToken

async function estadoAdmin() {
  return rpc('estado_admin', { p_token: adminToken })
}

async function abrir(browser, ruta, viewport) {
  const contexto = await browser.newContext({ viewport, acceptDownloads: true })
  const pagina = await contexto.newPage()
  await pagina.goto('#' + ruta)
  return pagina
}

async function ingresar(pagina, clave) {
  await pagina.goto('#/')
  await pagina.getByLabel('Clave').fill(clave)
  await pagina.getByRole('button', { name: 'Entrar' }).click()
}

async function elegir(pagina, letra) {
  await pagina.locator(`button[data-opcion="${letra}"]`).click()
  await expect(pagina.getByText(`¿Confirmar ${letra}?`)).toBeVisible()
  await pagina.locator('[data-prueba="confirmar"]').click()
}

test.beforeAll(async () => {
  const preparada = await prepararPartida({ respuesta: 120, votacion: 60, llamada: 20 })
  adminToken = preparada.admin
})

test.afterAll(async () => {
  await rpc('admin_configurar_tiempos', { p_token: adminToken, p_respuesta: 60, p_votacion: 60, p_llamada: 20 })
  await rpc('admin_nueva_partida', { p_token: adminToken, p_confirmacion: 'REINICIAR' })
  for (let i = 1; i <= 9; i++) await rpc('admin_liberar_sesion', { p_token: adminToken, p_equipo: i })
})

test('duelo completo con 50:50, público, recarga, rebote y exportación', async ({ browser }) => {
  // ---------- Ingreso ----------
  const pantalla = await abrir(browser, '/pantalla', { width: 1920, height: 1080 })
  await expect(pantalla.getByText('Esperando que inicie la partida')).toBeVisible()
  await pantalla.screenshot({ path: CAPTURAS + '01_pantalla_sin_iniciar.png' })

  const admin = await abrir(browser, '/', { width: 1366, height: 900 })
  await admin.screenshot({ path: CAPTURAS + '02_ingreso.png' })
  await ingresar(admin, 'clave-que-no-existe')
  await expect(admin.getByText('Clave incorrecta.')).toBeVisible()
  await ingresar(admin, 'ADMIN')
  await expect(admin).toHaveURL(/#\/admin$/)
  await expect(admin.getByText('Panel del moderador')).toBeVisible()
  // El panel abre en "Modo mesa"; el juego de duelos está en su propia pestaña
  await admin.getByRole('tab', { name: 'Modo duelos' }).click()

  const equipos = {}
  for (let i = 1; i <= 9; i++) {
    equipos[i] = await abrir(browser, '/', CELULAR)
    await ingresar(equipos[i], 'equipo' + i)
    await expect(equipos[i]).toHaveURL(/#\/equipo$/)
    await expect(equipos[i].getByText('Esperando que inicie la partida')).toBeVisible()
  }

  // Un segundo ingreso con la misma clave se rechaza
  const intruso = await abrir(browser, '/', CELULAR)
  await ingresar(intruso, 'EQUIPO1')
  await expect(intruso.getByText('Este equipo ya está conectado')).toBeVisible()
  await intruso.screenshot({ path: CAPTURAS + '03_equipo_ya_conectado.png' })

  // ---------- Sorteo y lanzamiento ----------
  await admin.getByRole('button', { name: 'Siguiente duelo' }).click()
  await expect.poll(async () => (await estadoAdmin()).partida.estado).toBe('presentando_duelo')
  const ea = await estadoAdmin()
  const a = ea.duelo.equipo_a
  const b = ea.duelo.equipo_b
  const correcta = ea.pregunta.correcta
  const votantes = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((i) => i !== a && i !== b)

  await expect(pantalla.locator('.versus')).toContainText(`Equipo ${a}`)
  await expect(pantalla.locator('.versus')).toContainText(`Equipo ${b}`)
  await pantalla.screenshot({ path: CAPTURAS + '04_pantalla_presentando_duelo.png' })
  await expect(equipos[a].getByText('¡Te toca!')).toBeVisible()

  await admin.getByRole('button', { name: 'Lanzar pregunta' }).click()
  await expect(pantalla.locator('[data-prueba="cronometro"]')).toBeVisible()
  await expect(pantalla.locator('button[data-opcion]')).toHaveCount(4)
  await expect(equipos[a].locator('button[data-opcion]')).toHaveCount(4)
  await expect(equipos[b].locator('button[data-opcion]')).toHaveCount(4)
  await expect(equipos[votantes[0]].getByText('Aún no es tu turno')).toBeVisible()
  await pantalla.screenshot({ path: CAPTURAS + '05_pantalla_respondiendo.png' })
  await equipos[a].screenshot({ path: CAPTURAS + '06_equipo_en_duelo.png' })
  await equipos[votantes[0]].screenshot({ path: CAPTURAS + '07_equipo_esperando_turno.png' })

  // ---------- 50:50 solo en la pantalla de quien lo usó ----------
  await equipos[a].locator('[data-comodin="5050"]').click()
  await expect(equipos[a].locator('button.opcion.quitada')).toHaveCount(2)
  await expect(equipos[a].locator('[data-comodin="5050"]')).toBeDisabled()
  await expect(equipos[a].locator(`button[data-opcion="${correcta}"]`)).not.toHaveClass(/quitada/)
  await equipos[b].waitForTimeout(1500)
  await expect(equipos[b].locator('button.opcion.quitada')).toHaveCount(0)
  await expect(pantalla.locator('button.opcion.quitada')).toHaveCount(0)
  await equipos[a].screenshot({ path: CAPTURAS + '08_equipo_despues_5050.png' })

  // ---------- Recarga a mitad del duelo ----------
  await equipos[a].reload()
  await expect(equipos[a].locator('button[data-opcion]')).toHaveCount(4)
  await expect(equipos[a].locator('button.opcion.quitada')).toHaveCount(2)
  await expect(equipos[a].locator('[data-prueba="nota"]')).toHaveText('Nota: 1.0')

  // ---------- Público (lo pide el equipo b) ----------
  await equipos[b].locator('[data-comodin="publico"]').click()
  await expect(pantalla.getByText('Tiempo pausado — votación del público')).toBeVisible()
  await expect(equipos[a].getByText('Tiempo pausado — votación del público')).toBeVisible()
  await pantalla.screenshot({ path: CAPTURAS + '09_pantalla_votacion.png' })

  const votanQueAciertan = votantes.slice(0, 4)
  for (const v of votantes) {
    const pagina = equipos[v]
    await expect(pagina.getByText(`Votación del público — ayuda al Equipo ${b}`)).toBeVisible()
    if (v === votantes[0]) await pagina.screenshot({ path: CAPTURAS + '10_equipo_votando.png' })
    const opcion = votanQueAciertan.includes(v) ? correcta : LETRAS.find((l) => l !== correcta)
    await elegir(pagina, opcion)
    if (v !== votantes[votantes.length - 1]) {
      await expect(pagina.getByText('Voto registrado')).toBeVisible()
    }
  }
  await equipos[votantes[0]].screenshot({ path: CAPTURAS + '11_equipo_voto_registrado.png' })

  // Al votar todos se reanuda; solo b ve los porcentajes
  await expect(equipos[b].locator('[data-prueba="barras-publico"]')).toBeVisible()
  await expect(equipos[b].locator('[data-prueba="barras-publico"]')).toContainText('7 votos')
  await expect(equipos[a].locator('[data-prueba="barras-publico"]')).toHaveCount(0)
  await expect(pantalla.locator('[data-prueba="barras-publico"]')).toHaveCount(0)
  await expect(pantalla.locator('button[data-opcion]')).toHaveCount(4)
  await equipos[b].screenshot({ path: CAPTURAS + '12_equipo_resultado_publico.png' })

  // ---------- a falla (rebote) y b acierta ----------
  const quitadas = await equipos[a].locator('button.opcion.quitada').evaluateAll((nodos) => nodos.map((n) => n.dataset.opcion))
  const fallo = LETRAS.find((l) => l !== correcta && !quitadas.includes(l))
  await elegir(equipos[a], fallo)
  await expect(equipos[a].getByText('Respuesta incorrecta — esperando al rival')).toBeVisible()
  await expect(equipos[b].getByText('¡Tu rival falló! Es tu turno')).toBeVisible()
  await expect(pantalla.getByText(`Equipo ${a} falló — turno de Equipo ${b}`)).toBeVisible()
  await equipos[b].screenshot({ path: CAPTURAS + '13_equipo_rival_fallo.png' })
  await pantalla.screenshot({ path: CAPTURAS + '14_pantalla_rival_fallo.png' })

  await elegir(equipos[b], correcta)
  await expect(pantalla.locator('[data-prueba="desenlace"]')).toHaveText(`Equipo ${b} acierta. Equipo ${a} pierde una vida.`)
  await expect(pantalla.locator('button.opcion.correcta')).toHaveCount(1)
  await expect(equipos[b].getByText('¡Correcto! +0.5')).toBeVisible()
  await expect(equipos[b].locator('[data-prueba="nota"]')).toHaveText('Nota: 1.5')
  await expect(equipos[a].getByText('Incorrecto — pierdes una vida')).toBeVisible()
  await expect(equipos[votantes[0]].getByText('Tu voto fue correcto: +0.5')).toBeVisible()
  await expect(equipos[votantes[0]].locator('[data-prueba="nota"]')).toHaveText('Nota: 1.5')
  await expect(equipos[votantes[6]].getByText('Tu voto no fue correcto')).toBeVisible()
  await pantalla.screenshot({ path: CAPTURAS + '15_pantalla_resultado.png' })
  await equipos[b].screenshot({ path: CAPTURAS + '16_equipo_correcto.png' })
  await equipos[a].screenshot({ path: CAPTURAS + '17_equipo_incorrecto.png' })
  await equipos[votantes[0]].screenshot({ path: CAPTURAS + '18_equipo_voto_correcto.png' })

  // ---------- Panel de administración y CSV ----------
  await expect(admin.locator('[data-prueba="estado-partida"]')).toHaveText('Mostrando resultado')
  await admin.screenshot({ path: CAPTURAS + '19_admin.png', fullPage: true })

  const [descarga] = await Promise.all([admin.waitForEvent('download'), admin.locator('[data-prueba="exportar-notas"]').click()])
  const ruta = await descarga.path()
  const bytes = readFileSync(ruta)
  expect([bytes[0], bytes[1], bytes[2]]).toEqual([0xef, 0xbb, 0xbf]) // BOM UTF-8
  const lineas = bytes.toString('utf8').slice(1).trim().split('\r\n')
  expect(lineas[0]).toBe('equipo;nota;vidas;aciertos;estado')
  expect(lineas).toHaveLength(10)
  expect(lineas).toContain(`Equipo ${b};1,5;3;1;Vivo`)
  expect(lineas).toContain(`Equipo ${a};1,0;2;0;Vivo`)
  expect(lineas).toContain(`Equipo ${votantes[0]};1,5;3;1;Vivo`)
  expect(lineas).toContain(`Equipo ${votantes[6]};1,0;3;0;Vivo`)

  const [descargaHistorial] = await Promise.all([
    admin.waitForEvent('download'),
    admin.getByRole('button', { name: 'Exportar historial (CSV)' }).click(),
  ])
  const historial = readFileSync(await descargaHistorial.path(), 'utf8')
  expect(historial.slice(1).split('\r\n')[0]).toBe('momento;tipo;detalle')
  expect(historial).toContain(';duelo_resuelto;')

  // ---------- Liberar sesión permite entrar de nuevo ----------
  await admin.locator(`[data-liberar="1"]`).click()
  await expect(admin.getByText('Sesión de Equipo 1 liberada.')).toBeVisible()
  await ingresar(intruso, 'EQUIPO1')
  await expect(intruso).toHaveURL(/#\/equipo$/)
  // La pestaña vieja del Equipo 1 pierde la sesión y vuelve al ingreso
  await expect(equipos[1].getByRole('button', { name: 'Entrar' })).toBeVisible()
  const paginaB = b === 1 ? intruso : equipos[b]

  // ---------- Finalizar ----------
  admin.once('dialog', (dialogo) => dialogo.accept())
  await admin.getByRole('button', { name: 'Finalizar partida' }).click()
  await expect(pantalla.locator('[data-prueba="final"]')).toHaveText('Partida finalizada')
  await expect(paginaB.locator('[data-prueba="nota-final"]')).toHaveText('Tu nota final: 1.5')
  await pantalla.screenshot({ path: CAPTURAS + '20_pantalla_finalizada.png' })
  await paginaB.screenshot({ path: CAPTURAS + '21_equipo_finalizada.png' })
})

test('llamada a un amigo eliminado y ganador en pantalla', async ({ browser }) => {
  await rpc('admin_nueva_partida', { p_token: adminToken, p_confirmacion: 'REINICIAR' })
  for (let i = 1; i <= 9; i++) await rpc('admin_liberar_sesion', { p_token: adminToken, p_equipo: i })
  // Solo 1 y 2 vivos, con una vida; 5 está eliminado y será el amigo
  for (let i = 1; i <= 9; i++) {
    await rpc('admin_ajustar_equipo', { p_token: adminToken, p_equipo: i, p_vidas: i <= 2 ? 1 : 0, p_nota: 1.0 })
  }

  const pantalla = await abrir(browser, '/pantalla', { width: 1920, height: 1080 })
  const paginas = {}
  for (const i of [1, 2, 5]) {
    paginas[i] = await abrir(browser, '/', CELULAR)
    await ingresar(paginas[i], 'EQUIPO' + i)
    await expect(paginas[i]).toHaveURL(/#\/equipo$/)
  }
  await expect(paginas[5].getByText('Fuiste eliminado')).toBeVisible()
  await paginas[5].screenshot({ path: CAPTURAS + '22_equipo_eliminado.png' })

  await rpc('admin_siguiente_duelo', { p_token: adminToken })
  await rpc('admin_lanzar_pregunta', { p_token: adminToken })
  const ea = await estadoAdmin()
  const correcta = ea.pregunta.correcta
  const llama = ea.duelo.equipo_a
  const finAntes = new Date(ea.duelo.fin_respuesta).getTime()

  await paginas[llama].locator('[data-comodin="llamada"]').click()
  await expect(paginas[llama].locator(`[data-amigo="${3 - llama}"]`)).toBeDisabled()
  await paginas[llama].screenshot({ path: CAPTURAS + '23_equipo_eligiendo_amigo.png' })
  await paginas[llama].locator('[data-amigo="5"]').click()
  await expect(paginas[llama].getByText('Esperando la respuesta del Equipo 5…')).toBeVisible()
  await expect(paginas[llama].locator('button[data-opcion]').first()).toBeDisabled()
  const finDespues = new Date((await estadoAdmin()).duelo.fin_respuesta).getTime()
  expect(finDespues - finAntes).toBe(20000)

  await expect(paginas[5].getByText(`Estás ayudando al Equipo ${llama}`)).toBeVisible()
  await paginas[5].screenshot({ path: CAPTURAS + '24_equipo_amigo.png' })
  await elegir(paginas[5], correcta)

  await expect(pantalla.locator('[data-prueba="final"]')).toHaveText(`¡Ganador: Equipo ${llama}!`)
  await expect(paginas[llama].locator('[data-prueba="nota-final"]')).toHaveText('Tu nota final: 1.5')
  await expect(paginas[5].locator('[data-prueba="nota-final"]')).toHaveText('Tu nota final: 1.5')
  await pantalla.screenshot({ path: CAPTURAS + '25_pantalla_ganador.png' })
})
