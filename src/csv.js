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
