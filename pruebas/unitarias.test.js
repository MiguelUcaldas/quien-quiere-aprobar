// Pruebas unitarias del frontend: no necesitan base de datos.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { areaCanonica, validarArchivoPreguntas, validarPregunta } from '../src/validarPreguntas.js'
import { csvHistorial, csvNotas, formatearNota, generarCsv } from '../src/csv.js'
import { calcularDiferencia, segundosRestantes } from '../src/reloj.js'

const valida = () => ({
  id: 'INT-001',
  nivel: 2,
  area: 'Integración',
  enunciado: '¿Qué documento autoriza formalmente el proyecto?',
  opciones: { A: 'Acta de constitución', B: 'EDT', C: 'Cronograma', D: 'Registro de interesados' },
  correcta: 'A',
  explicacion: 'El acta de constitución autoriza formalmente el proyecto.',
})

describe('Validador del banco de preguntas', () => {
  it('acepta el archivo de ejemplo del repositorio', () => {
    const texto = readFileSync(new URL('../preguntas/preguntas.ejemplo.json', import.meta.url), 'utf8')
    const r = validarArchivoPreguntas(texto)
    expect(r.ok).toBe(true)
    expect(r.errores).toEqual([])
    expect(r.validas).toHaveLength(3)
    expect(r.porNivel).toEqual({ 1: 1, 2: 1, 3: 1 })
    expect(r.porArea).toEqual({ Alcance: 1, Riesgos: 1, Adquisiciones: 1 })
  })

  it('acepta una pregunta bien formada', () => {
    expect(validarPregunta(valida())).toEqual([])
  })

  it('reconoce las áreas aunque falten tildes o cambien mayúsculas', () => {
    expect(areaCanonica('integracion')).toBe('Integración')
    expect(areaCanonica('  ADQUISICIONES ')).toBe('Adquisiciones')
    expect(areaCanonica('Cronograma')).toBeNull()
  })

  it('rechaza cada error con un mensaje claro', () => {
    const casos = [
      [{ id: '' }, 'Falta el id.'],
      [{ nivel: 4 }, 'El nivel debe ser 1, 2 o 3.'],
      [{ nivel: '1' }, 'El nivel debe ser 1, 2 o 3.'],
      [{ area: 'Calidad' }, 'El área debe ser una de'],
      [{ enunciado: '   ' }, 'Falta el enunciado.'],
      [{ opciones: { A: 'x', B: 'y', C: 'z' } }, 'exactamente A, B, C y D'],
      [{ opciones: { A: 'x', B: 'y', C: 'z', D: 'w', E: 'v' } }, 'exactamente A, B, C y D'],
      [{ opciones: { A: 'x', B: '', C: 'z', D: 'w' } }, 'Ninguna opción puede estar vacía.'],
      [{ opciones: null }, 'Faltan las opciones'],
      [{ correcta: 'E' }, 'La respuesta correcta debe ser A, B, C o D.'],
      [{ explicacion: '' }, 'Falta la explicación.'],
      [{ explicacion: 'x'.repeat(300) }, 'muy larga'],
    ]
    for (const [cambio, mensaje] of casos) {
      const errores = validarPregunta({ ...valida(), ...cambio })
      expect(errores.join(' '), JSON.stringify(cambio)).toContain(mensaje)
    }
  })

  it('detecta JSON inválido, forma incorrecta e ids repetidos', () => {
    expect(validarArchivoPreguntas('{no es json').error).toMatch(/JSON válido/)
    expect(validarArchivoPreguntas('{"otra": []}').error).toMatch(/preguntas/)
    const r = validarArchivoPreguntas(JSON.stringify({ preguntas: [valida(), valida(), { ...valida(), id: 'X', nivel: 9 }] }))
    expect(r.validas).toHaveLength(1)
    expect(r.errores).toHaveLength(2)
    expect(r.errores[0]).toMatchObject({ indice: 2, id: 'INT-001' })
    expect(r.errores[0].errores.join(' ')).toMatch(/repetido/)
    expect(r.errores[1].indice).toBe(3)
  })

  it('también acepta una lista suelta de preguntas', () => {
    const r = validarArchivoPreguntas(JSON.stringify([valida()]))
    expect(r.ok).toBe(true)
    expect(r.validas).toHaveLength(1)
  })
})

describe('CSV para Excel en español', () => {
  const notas = [
    { equipo: 'Equipo 1', nota: 2.5, vidas: 0, aciertos: 3, estado: 'Eliminado' },
    { equipo: 'Equipo 2', nota: 5, vidas: 2, aciertos: 8, estado: 'Ganador' },
  ]

  it('empieza con BOM UTF-8, usa ";" y la cabecera pedida', () => {
    const csv = csvNotas(notas)
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    const lineas = csv.slice(1).trim().split('\r\n')
    expect(lineas[0]).toBe('equipo;nota;vidas;aciertos;estado')
    expect(lineas[1]).toBe('Equipo 1;2,5;0;3;Eliminado')
    expect(lineas[2]).toBe('Equipo 2;5,0;2;8;Ganador')
  })

  it('formatea la nota con coma decimal', () => {
    expect(formatearNota(1)).toBe('1,0')
    expect(formatearNota('3.5')).toBe('3,5')
  })

  it('conserva tildes y escapa los campos con ; o comillas', () => {
    const csv = generarCsv(['a', 'b'], [{ a: 'Integración; "Alcance"', b: 'ñandú' }])
    expect(csv).toContain('"Integración; ""Alcance"""')
    expect(csv).toContain('ñandú')
  })

  it('el historial lleva el detalle como JSON en una sola columna', () => {
    const csv = csvHistorial([{ momento: '2026-11-22T10:00:00Z', tipo: 'voto', detalle: { equipo: 3, opcion: 'B' } }])
    const lineas = csv.slice(1).trim().split('\r\n')
    expect(lineas[0]).toBe('momento;tipo;detalle')
    expect(lineas[1]).toContain(';voto;')
    expect(lineas[1]).toContain('""equipo"":3')
  })
})

describe('Reloj', () => {
  it('calcula la diferencia con el servidor usando la mitad del viaje', () => {
    const antes = 1000000
    const despues = 1000200
    const horaServidor = new Date(1000100 + 5000).toISOString()
    expect(calcularDiferencia(horaServidor, antes, despues)).toBe(5000)
  })

  it('segundos restantes nunca es negativo y es null sin fin', () => {
    const ahora = Date.parse('2026-11-22T10:00:00Z')
    expect(segundosRestantes('2026-11-22T10:00:30Z', ahora)).toBe(30)
    expect(segundosRestantes('2026-11-22T09:59:00Z', ahora)).toBe(0)
    expect(segundosRestantes(null, ahora)).toBeNull()
    // Postgres envía microsegundos
    expect(segundosRestantes('2026-11-22T10:00:01.500000+00:00', ahora)).toBeCloseTo(1.5, 3)
  })
})
