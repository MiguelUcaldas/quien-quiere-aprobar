// Prueba de punta a punta del MODO MESA en un celular (390x844):
// registro → 6 preguntas (con 50:50, cambiar pregunta, un error y una recarga) → nota final,
// y después la descarga del CSV para el profesor desde el panel.
import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import jsQR from 'jsqr'
import { PNG } from 'pngjs'
import { correctaDe, olvidarCorrectas, rpc, tokenAdmin } from '../ayudas.js'

const CAPTURAS = 'pruebas/capturas/mesa/'
const CELULAR = { width: 390, height: 844 }
const LETRAS = ['A', 'B', 'C', 'D']
const NOMBRE = 'Laura Martínez Gómez'

test.beforeAll(async () => {
  olvidarCorrectas()
  const admin = await tokenAdmin()
  await rpc('admin_mesa_configurar_tiempo', { p_token: admin, p_segundos: 60 })
  await rpc('admin_mesa_borrar_todo', { p_token: admin, p_confirmacion: 'BORRAR' })
})

async function elegir(pagina, letra) {
  await pagina.locator(`button[data-opcion="${letra}"]`).click()
  await pagina.locator('[data-prueba="confirmar"]').click()
}

async function enunciadoActual(pagina) {
  return (await pagina.locator('[data-prueba="enunciado"]').textContent()).trim()
}

test('modo mesa en celular: registro, 6 preguntas, nota final y CSV del profesor', async ({ browser }) => {
  const contexto = await browser.newContext({ viewport: CELULAR, isMobile: true, hasTouch: true })
  const celular = await contexto.newPage()
  await celular.goto('#/mesa')

  // ---------- Registro ----------
  await expect(celular.getByLabel('Nombre completo')).toBeVisible()
  await expect(celular.getByRole('button', { name: 'Empezar' })).toBeDisabled()
  // Marca: nombre, subtítulo, las 7 áreas, bienvenida y pie, sin cortarse a 390 px
  await expect(celular.getByRole('heading', { name: 'Desafío PMBOK' })).toBeVisible()
  await expect(celular.getByText('Gestión de Proyectos según PMBOK® 6ª edición')).toBeVisible()
  await expect(celular.locator('.areas-juego li')).toHaveText(['Integración', 'Alcance', 'Recursos', 'Comunicaciones', 'Riesgos', 'Adquisiciones', 'Interesados'])
  await expect(celular.locator('[data-prueba="bienvenida"]')).toHaveText(
    'Pon a prueba lo que sabes de gestión de proyectos. 6 preguntas, 3 vidas y 2 comodines.',
  )
  await expect(celular.locator('[data-prueba="pie-equipo"]')).toHaveText(
    'Presentado por el Equipo 10 — Gestión de Proyectos según PMBOK (demás gestiones)',
  )
  await expect(celular.getByText(/Quién quiere aprobar/)).toHaveCount(0)
  const titulo = await celular.getByRole('heading', { name: 'Desafío PMBOK' }).boundingBox()
  expect(titulo.x).toBeGreaterThanOrEqual(0)
  expect(titulo.x + titulo.width).toBeLessThanOrEqual(390)
  expect(await celular.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  expect(await celular.title()).toContain('Desafío PMBOK')
  await celular.screenshot({ path: CAPTURAS + '01_registro.png' })
  await celular.getByLabel('Nombre completo').fill(NOMBRE)
  await celular.getByLabel('Equipo de trabajo').selectOption('7')
  await celular.getByRole('button', { name: 'Empezar' }).click()

  // ---------- Pregunta 1: 50:50 y acierto ----------
  await expect(celular.getByText('Pregunta 1 de 6')).toBeVisible()
  await expect(celular.locator('[data-prueba="cronometro"]')).toBeVisible()
  await expect(celular.locator('[data-prueba="etiqueta-area"]')).toHaveText(
    /^(Integración|Alcance|Recursos|Comunicaciones|Riesgos|Adquisiciones|Interesados)$/,
  )
  await celular.screenshot({ path: CAPTURAS + '02_pregunta.png' })
  let enunciado = await enunciadoActual(celular)
  let correcta = await correctaDe(enunciado)
  await celular.locator('[data-comodin="5050"]').click()
  await expect(celular.locator('button.opcion.quitada')).toHaveCount(2)
  await expect(celular.locator('[data-comodin="5050"]')).toBeDisabled()
  await expect(celular.locator(`button[data-opcion="${correcta}"]`)).not.toHaveClass(/quitada/)
  await celular.screenshot({ path: CAPTURAS + '03_despues_5050.png' })
  await celular.locator(`button[data-opcion="${correcta}"]`).click()
  await celular.screenshot({ path: CAPTURAS + '04_confirmar.png' })
  await celular.locator('[data-prueba="confirmar"]').click()
  await expect(celular.locator('[data-prueba="resultado"]')).toHaveText('¡Correcto! +0.5')
  await expect(celular.locator('[data-prueba="explicacion"]')).not.toBeEmpty()
  await expect(celular.locator('[data-prueba="nota"]')).toHaveText('Nota: 2.5')
  await celular.screenshot({ path: CAPTURAS + '05_correcto.png' })
  await celular.locator('[data-prueba="siguiente"]').click()

  // ---------- Pregunta 2: cambiar pregunta y acierto ----------
  await expect(celular.getByText('Pregunta 2 de 6')).toBeVisible()
  const antes = await enunciadoActual(celular)
  await celular.locator('[data-comodin="cambio"]').click()
  await expect(celular.locator('[data-prueba="enunciado"]')).not.toHaveText(antes)
  await expect(celular.getByText('Pregunta 2 de 6')).toBeVisible()
  await expect(celular.locator('[data-comodin="cambio"]')).toBeDisabled()
  await celular.screenshot({ path: CAPTURAS + '06_pregunta_cambiada.png' })
  await elegir(celular, await correctaDe(await enunciadoActual(celular)))
  await expect(celular.locator('[data-prueba="resultado"]')).toHaveText('¡Correcto! +0.5')
  await celular.locator('[data-prueba="siguiente"]').click()

  // ---------- Pregunta 3: recarga a mitad de pregunta y error ----------
  await expect(celular.getByText('Pregunta 3 de 6')).toBeVisible()
  enunciado = await enunciadoActual(celular)
  await celular.reload()
  await expect(celular.getByText('Pregunta 3 de 6')).toBeVisible()
  await expect(celular.locator('[data-prueba="enunciado"]')).toHaveText(enunciado)
  await expect(celular.locator('[data-prueba="nota"]')).toHaveText('Nota: 3.0')
  correcta = await correctaDe(enunciado)
  const incorrecta = LETRAS.find((l) => l !== correcta)
  await elegir(celular, incorrecta)
  await expect(celular.locator('[data-prueba="resultado"]')).toHaveText('Incorrecto — pierdes una vida')
  await expect(celular.locator(`button[data-opcion="${correcta}"]`)).toHaveClass(/correcta/)
  await expect(celular.locator(`button[data-opcion="${incorrecta}"]`)).toHaveClass(/incorrecta/)
  await expect(celular.locator('.mesa-marcador .corazon.lleno')).toHaveCount(2)
  await celular.screenshot({ path: CAPTURAS + '07_incorrecto.png', fullPage: true })
  await celular.locator('[data-prueba="siguiente"]').click()

  // ---------- Preguntas 4 a 6: aciertos ----------
  for (let numero = 4; numero <= 6; numero++) {
    await expect(celular.getByText(`Pregunta ${numero} de 6`)).toBeVisible()
    await elegir(celular, await correctaDe(await enunciadoActual(celular)))
    await expect(celular.locator('[data-prueba="resultado"]')).toHaveText('¡Correcto! +0.5')
    if (numero < 6) await celular.locator('[data-prueba="siguiente"]').click()
  }
  await expect(celular.locator('[data-prueba="siguiente"]')).toHaveText('Ver mi nota')
  await celular.locator('[data-prueba="siguiente"]').click()

  // ---------- Pantalla final ----------
  await expect(celular.getByText('¡Terminaste!')).toBeVisible()
  await expect(celular.locator('[data-prueba="nota-final"]')).toHaveText('Tu nota: 4.5')
  await expect(celular.locator('[data-prueba="aciertos"]')).toHaveText('5')
  await expect(celular.locator('[data-prueba="vidas-restantes"]')).toHaveText('2')
  await expect(celular.locator('[data-prueba="pie-equipo"]')).toBeVisible()
  await celular.screenshot({ path: CAPTURAS + '08_final.png' })

  // Recargar en la pantalla final la mantiene; "Jugar otra vez" vuelve al registro con los datos
  await celular.reload()
  await expect(celular.locator('[data-prueba="nota-final"]')).toHaveText('Tu nota: 4.5')
  await celular.locator('[data-prueba="jugar-otra-vez"]').click()
  await expect(celular.getByLabel('Nombre completo')).toHaveValue(NOMBRE)
  await expect(celular.getByLabel('Equipo de trabajo')).toHaveValue('7')

  // Segundo intento que se queda a medias (cuenta como intento)
  await celular.getByRole('button', { name: 'Empezar' }).click()
  await expect(celular.getByText('Pregunta 1 de 6')).toBeVisible()

  // ---------- Panel del administrador ----------
  const contextoAdmin = await browser.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true })
  const admin = await contextoAdmin.newPage()
  await admin.goto('#/')
  await admin.getByLabel('Clave').fill('ADMIN')
  await admin.getByRole('button', { name: 'Entrar' }).click()
  await expect(admin.getByRole('tab', { name: 'Modo mesa' })).toHaveAttribute('aria-selected', 'true')
  await expect(admin.locator('[data-prueba="mesa-personas"]')).toHaveText('1')
  await expect(admin.locator('[data-prueba="mesa-partidas"]')).toHaveText('2')
  await expect(admin.locator('[data-prueba="mesa-promedio"]')).toHaveText('4.50')
  await expect(admin.locator('[data-prueba="tabla-mesa"]')).toContainText(NOMBRE)
  await expect(admin.locator('[data-prueba="tabla-mesa"]')).toContainText('Terminada')
  await expect(admin.locator('[data-prueba="tabla-mesa"]')).toContainText('Jugando')
  await admin.screenshot({ path: CAPTURAS + '09_panel_mesa.png', fullPage: true })

  const [descarga] = await Promise.all([
    admin.waitForEvent('download'),
    admin.locator('[data-prueba="descargar-notas-profesor"]').click(),
  ])
  expect(descarga.suggestedFilename()).toMatch(/^notas_mesa_profesor_.*\.csv$/)
  const csv = readFileSync(await descarga.path(), 'utf8')
  expect(csv.charCodeAt(0)).toBe(0xfeff)
  expect(csv.slice(1).trim().split('\r\n')).toEqual(['equipo;nombre;mejor_nota;intentos', `7;${NOMBRE};4,5;2`])

  const [descargaIntentos] = await Promise.all([
    admin.waitForEvent('download'),
    admin.locator('[data-prueba="descargar-intentos"]').click(),
  ])
  const intentos = readFileSync(await descargaIntentos.path(), 'utf8').slice(1).trim().split('\r\n')
  expect(intentos).toHaveLength(3)
  expect(intentos[0]).toBe('equipo;nombre;nota;aciertos;vidas;preguntas_respondidas;usado_5050;usado_cambio;estado;inicio;fin')

  // Botón "Ver QR": abre #/qr en una pestaña nueva
  const verQr = admin.locator('[data-prueba="ver-qr"]')
  await expect(verQr).toHaveText('Ver QR')
  await expect(verQr).toHaveAttribute('target', '_blank')
  await expect(verQr).toHaveAttribute('rel', 'noopener')
  await expect(verQr).toHaveAttribute('href', /#\/qr$/)
  const [pestanaQr] = await Promise.all([contextoAdmin.waitForEvent('page'), verQr.click()])
  await expect(pestanaQr).toHaveURL(/#\/qr$/)
  await expect(pestanaQr.locator('[data-prueba="qr"]')).toBeVisible()
  await pestanaQr.close()

  // Borrar una partida: confirmación en la misma fila, "No" la deja, "Sí" la borra
  const filaJugando = admin.locator('[data-prueba="tabla-mesa"] tr', { hasText: 'Jugando' })
  await filaJugando.locator('[data-prueba="borrar-partida"]').click()
  await expect(filaJugando).toContainText(`¿Borrar a ${NOMBRE}?`)
  await admin.screenshot({ path: CAPTURAS + '10_confirmar_borrar_fila.png' })
  await filaJugando.locator('[data-prueba="borrar-no"]').click()
  await expect(filaJugando.locator('[data-prueba="borrar-partida"]')).toBeVisible()
  await expect(admin.locator('[data-prueba="mesa-partidas"]')).toHaveText('2')
  await filaJugando.locator('[data-prueba="borrar-partida"]').click()
  await filaJugando.locator('[data-prueba="borrar-si"]').click()
  await expect(admin.getByText(`Partida de ${NOMBRE} borrada.`)).toBeVisible()
  await expect(admin.locator('[data-prueba="mesa-partidas"]')).toHaveText('1')
  await expect(admin.locator('[data-prueba="tabla-mesa"] tbody tr')).toHaveCount(1)
  await expect(admin.locator('[data-prueba="tabla-mesa"]')).toContainText('Terminada')

  // El modo duelos sigue en su propia pestaña
  await admin.getByRole('tab', { name: 'Modo duelos' }).click()
  await expect(admin.locator('[data-prueba="estado-partida"]')).toBeVisible()

  await contexto.close()
  await contextoAdmin.close()
})

test('#/qr muestra solo la marca y un QR que apunta a #/mesa', async ({ browser }) => {
  // Portátil en pantalla completa
  const contexto = await browser.newContext({ viewport: { width: 1366, height: 768 } })
  const pagina = await contexto.newPage()
  await pagina.goto('#/qr')
  const qr = pagina.locator('[data-prueba="qr"]')
  await expect(qr).toBeVisible()
  await expect(pagina.getByRole('heading', { name: 'Desafío PMBOK' })).toBeVisible()
  await expect(pagina.getByText('Gestión de Proyectos según PMBOK® 6ª edición')).toBeVisible()
  await expect(pagina.getByText('Escanea con tu celular para jugar')).toBeVisible()
  await expect(pagina.locator('[data-prueba="pie-equipo"]')).toBeVisible()
  // Sin menús, botones, enlaces ni datos del admin
  await expect(pagina.locator('button, a, nav, input, select')).toHaveCount(0)

  // La URL esperada sale de donde está abierta la página: origin + pathname + '#/mesa'
  const esperada = await pagina.evaluate(() => window.location.origin + window.location.pathname + '#/mesa')
  expect(esperada).toMatch(/\/quien-quiere-aprobar\/#\/mesa$/)
  await expect(qr).toHaveAttribute('data-url', esperada)

  // El QR ocupa la mayor parte de la pantalla y cabe completo sin desplazarse
  const caja = await pagina.locator('[data-prueba="qr-recuadro"]').boundingBox()
  expect(caja.height).toBeGreaterThan(768 * 0.55)
  expect(caja.y + caja.height).toBeLessThanOrEqual(768)
  expect(await pagina.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(768)
  await pagina.screenshot({ path: CAPTURAS + '11_pagina_qr.png' })

  // Se lee el QR de la imagen real (recuadro blanco con su zona de silencio)
  const imagen = PNG.sync.read(await pagina.locator('[data-prueba="qr-recuadro"]').screenshot())
  const leido = jsQR(new Uint8ClampedArray(imagen.data), imagen.width, imagen.height)
  expect(leido).not.toBeNull()
  expect(leido.data).toBe(esperada)

  // También se lee en un celular vertical
  await pagina.setViewportSize({ width: 390, height: 844 })
  await expect(qr).toBeVisible()
  const chica = PNG.sync.read(await pagina.locator('[data-prueba="qr-recuadro"]').screenshot())
  expect(jsQR(new Uint8ClampedArray(chica.data), chica.width, chica.height).data).toBe(esperada)
  expect(await pagina.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await contexto.close()
})
