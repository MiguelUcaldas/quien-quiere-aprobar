// Partida completa en #/mesa contra la página PUBLICADA, en un celular (390x844),
// y revisión del panel. Las respuestas correctas salen del preguntas.json local
// (no se usa ninguna clave secreta de la nube). La clave del admin llega por CLAVE_ADMIN.
import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'

const CAPTURAS = 'pruebas/capturas/produccion/'
const NOMBRE = 'PRUEBA DESPLIEGUE'
const LETRAS = ['A', 'B', 'C', 'D']
const banco = JSON.parse(readFileSync('preguntas/preguntas.json', 'utf8')).preguntas
const correctas = new Map(banco.map((p) => [p.enunciado.trim(), p.correcta]))

function correctaDe(enunciado) {
  const letra = correctas.get(enunciado)
  if (!letra) throw new Error('La pregunta publicada no está en preguntas.json: ' + enunciado)
  return letra
}

async function enunciadoActual(pagina) {
  return (await pagina.locator('[data-prueba="enunciado"]').textContent()).trim()
}

async function elegir(pagina, letra) {
  await pagina.locator(`button[data-opcion="${letra}"]`).click()
  await pagina.locator('[data-prueba="confirmar"]').click()
}

test('producción: partida completa en #/mesa y la ve el panel', async ({ browser }) => {
  if (!process.env.CLAVE_ADMIN) throw new Error('Falta CLAVE_ADMIN')
  const contexto = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const celular = await contexto.newPage()
  await celular.goto('#/mesa')
  await expect(celular.getByLabel('Nombre completo')).toBeVisible()
  await celular.screenshot({ path: CAPTURAS + '01_registro.png' })
  await celular.getByLabel('Nombre completo').fill(NOMBRE)
  await celular.getByLabel('Equipo de trabajo').selectOption('10')
  await celular.getByRole('button', { name: 'Empezar' }).click()

  for (let numero = 1; numero <= 6; numero++) {
    await expect(celular.getByText(`Pregunta ${numero} de 6`)).toBeVisible()
    if (numero === 1) {
      await celular.screenshot({ path: CAPTURAS + '02_pregunta.png' })
      await celular.locator('[data-comodin="5050"]').click()
      await expect(celular.locator('button.opcion.quitada')).toHaveCount(2)
    }
    if (numero === 2) {
      const antes = await enunciadoActual(celular)
      await celular.locator('[data-comodin="cambio"]').click()
      await expect(celular.locator('[data-prueba="enunciado"]')).not.toHaveText(antes)
    }
    const correcta = correctaDe(await enunciadoActual(celular))
    if (numero === 3) {
      await elegir(celular, LETRAS.find((l) => l !== correcta))
      await expect(celular.locator('[data-prueba="resultado"]')).toHaveText('Incorrecto — pierdes una vida')
      await celular.screenshot({ path: CAPTURAS + '03_incorrecto.png', fullPage: true })
    } else {
      await elegir(celular, correcta)
      await expect(celular.locator('[data-prueba="resultado"]')).toHaveText('¡Correcto! +0.5')
    }
    await celular.locator('[data-prueba="siguiente"]').click()
  }

  await expect(celular.locator('[data-prueba="nota-final"]')).toHaveText('Tu nota: 4.5')
  await expect(celular.locator('[data-prueba="vidas-restantes"]')).toHaveText('2')
  await celular.screenshot({ path: CAPTURAS + '04_final.png' })

  const contextoAdmin = await browser.newContext({ viewport: { width: 1366, height: 900 } })
  const admin = await contextoAdmin.newPage()
  await admin.goto('#/')
  await admin.getByLabel('Clave').fill(process.env.CLAVE_ADMIN)
  await admin.getByRole('button', { name: 'Entrar' }).click()
  await expect(admin.getByRole('tab', { name: 'Modo mesa' })).toHaveAttribute('aria-selected', 'true')
  await expect(admin.locator('[data-prueba="tabla-mesa"]')).toContainText(NOMBRE)
  await expect(admin.locator('[data-prueba="tabla-mesa"]')).toContainText('Equipo 10')
  await expect(admin.locator('[data-prueba="tabla-mesa"]')).toContainText('4.5')
  await expect(admin.locator('[data-prueba="resumen-preguntas"]')).toContainText('Nivel 1: 40 · Nivel 2: 15 · Nivel 3: 5')
  await admin.screenshot({ path: CAPTURAS + '05_panel_con_prueba.png', fullPage: true })

  // Limpieza: borrar las partidas de prueba desde el panel y confirmar que queda en 0
  await admin.getByLabel('Confirmación borrar').fill('BORRAR')
  await admin.getByRole('button', { name: 'Borrar todas' }).click()
  await expect(admin.getByText('Partidas del modo mesa borradas.')).toBeVisible()
  await expect(admin.locator('[data-prueba="mesa-partidas"]')).toHaveText('0')
  await expect(admin.locator('[data-prueba="mesa-personas"]')).toHaveText('0')
  await expect(admin.getByText('Aún no hay partidas.')).toBeVisible()
  await admin.screenshot({ path: CAPTURAS + '06_panel_en_cero.png', fullPage: true })

  await contexto.close()
  await contextoAdmin.close()
})
