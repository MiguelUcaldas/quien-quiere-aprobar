// CSV pensado para Excel en español (Colombia): BOM UTF-8, separador ";"
// y coma como separador decimal.

const BOM = '﻿'

function escaparCampo(valor) {
  if (valor === null || valor === undefined) return ''
  const texto = String(valor)
  if (/[";\r\n]/.test(texto)) {
    return '"' + texto.replace(/"/g, '""') + '"'
  }
  return texto
}

export function generarCsv(columnas, filas) {
  const lineas = [columnas.map(escaparCampo).join(';')]
  for (const fila of filas) {
    lineas.push(columnas.map((columna) => escaparCampo(fila[columna])).join(';'))
  }
  return BOM + lineas.join('\r\n') + '\r\n'
}

export function formatearNota(nota) {
  return Number(nota).toFixed(1).replace('.', ',')
}

export function csvNotas(notas) {
  const filas = notas.map((n) => ({
    equipo: n.equipo,
    nota: formatearNota(n.nota),
    vidas: n.vidas,
    aciertos: n.aciertos,
    estado: n.estado,
  }))
  return generarCsv(['equipo', 'nota', 'vidas', 'aciertos', 'estado'], filas)
}

export function csvHistorial(historial) {
  const filas = historial.map((h) => ({
    momento: new Date(h.momento).toLocaleString('es-CO'),
    tipo: h.tipo,
    detalle: JSON.stringify(h.detalle),
  }))
  return generarCsv(['momento', 'tipo', 'detalle'], filas)
}

// Fecha y hora para el nombre de los archivos: 2026-11-30_1530
export function fechaArchivo() {
  const d = new Date()
  const dos = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}_${dos(d.getHours())}${dos(d.getMinutes())}`
}

// ---- Modo mesa ----

// Una fila por persona (el servidor ya agrupa y ordena por equipo y nombre).
export function csvMesaPorPersona(porPersona) {
  const filas = porPersona.map((p) => ({
    equipo: p.equipo,
    nombre: p.nombre,
    mejor_nota: formatearNota(p.mejor_nota),
    intentos: p.intentos,
  }))
  return generarCsv(['equipo', 'nombre', 'mejor_nota', 'intentos'], filas)
}

function fechaHora(valor) {
  return valor ? new Date(valor).toLocaleString('es-CO') : ''
}

export function csvMesaIntentos(intentos) {
  const filas = intentos.map((i) => ({
    equipo: i.equipo,
    nombre: i.nombre,
    nota: formatearNota(i.nota),
    aciertos: i.aciertos,
    vidas: i.vidas,
    preguntas_respondidas: i.preguntas_respondidas,
    usado_5050: i.usado_5050 ? 'Sí' : 'No',
    usado_cambio: i.usado_cambio ? 'Sí' : 'No',
    estado: i.estado,
    inicio: fechaHora(i.creada),
    fin: fechaHora(i.terminada),
  }))
  return generarCsv(
    ['equipo', 'nombre', 'nota', 'aciertos', 'vidas', 'preguntas_respondidas', 'usado_5050', 'usado_cambio', 'estado', 'inicio', 'fin'],
    filas,
  )
}

export function descargarArchivo(nombre, contenido) {
  const blob = new Blob([contenido], { type: 'text/csv;charset=utf-8' })
  const enlace = document.createElement('a')
  enlace.href = URL.createObjectURL(blob)
  enlace.download = nombre
  document.body.appendChild(enlace)
  enlace.click()
  enlace.remove()
  setTimeout(() => URL.revokeObjectURL(enlace.href), 1000)
}
