// Validación del banco de preguntas en el navegador, para avisar antes de subirlo.
// El servidor vuelve a validar todo (admin_cargar_preguntas), porque es quien decide.

export const AREAS = ['Integración', 'Alcance', 'Recursos', 'Comunicaciones', 'Riesgos', 'Adquisiciones', 'Interesados']

const LARGO_MAXIMO_EXPLICACION = 250

function sinTildes(texto) {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

export function areaCanonica(area) {
  if (typeof area !== 'string') return null
  return AREAS.find((a) => sinTildes(a) === sinTildes(area)) || null
}

function textoLleno(valor) {
  return typeof valor === 'string' && valor.trim() !== ''
}

export function validarPregunta(pregunta) {
  const errores = []
  if (!pregunta || typeof pregunta !== 'object' || Array.isArray(pregunta)) {
    return ['No es un objeto.']
  }
  if (!textoLleno(pregunta.id)) errores.push('Falta el id.')
  if (![1, 2, 3].includes(pregunta.nivel)) errores.push('El nivel debe ser 1, 2 o 3.')
  if (!areaCanonica(pregunta.area)) errores.push('El área debe ser una de: ' + AREAS.join(', ') + '.')
  if (!textoLleno(pregunta.enunciado)) errores.push('Falta el enunciado.')

  const opciones = pregunta.opciones
  if (!opciones || typeof opciones !== 'object' || Array.isArray(opciones)) {
    errores.push('Faltan las opciones A, B, C y D.')
  } else {
    const claves = Object.keys(opciones).sort().join(',')
    if (claves !== 'A,B,C,D') {
      errores.push('Las opciones deben ser exactamente A, B, C y D.')
    } else if (Object.values(opciones).some((texto) => !textoLleno(texto))) {
      errores.push('Ninguna opción puede estar vacía.')
    }
  }

  const correcta = typeof pregunta.correcta === 'string' ? pregunta.correcta.trim().toUpperCase() : ''
  if (!['A', 'B', 'C', 'D'].includes(correcta)) errores.push('La respuesta correcta debe ser A, B, C o D.')

  if (!textoLleno(pregunta.explicacion)) {
    errores.push('Falta la explicación.')
  } else if (pregunta.explicacion.trim().length > LARGO_MAXIMO_EXPLICACION) {
    errores.push('La explicación es muy larga (máximo unos 200 caracteres).')
  }
  return errores
}

// Recibe el texto del archivo y devuelve un resumen con las válidas y los errores.
export function validarArchivoPreguntas(texto) {
  let datos
  try {
    datos = JSON.parse(texto)
  } catch {
    return { ok: false, error: 'El archivo no es un JSON válido.', validas: [], errores: [], porNivel: {}, porArea: {} }
  }
  const lista = Array.isArray(datos) ? datos : datos && Array.isArray(datos.preguntas) ? datos.preguntas : null
  if (!lista) {
    return { ok: false, error: 'El archivo debe tener la forma {"preguntas": [ ... ]}.', validas: [], errores: [], porNivel: {}, porArea: {} }
  }

  const validas = []
  const errores = []
  const vistos = new Set()
  const porNivel = { 1: 0, 2: 0, 3: 0 }
  const porArea = {}

  lista.forEach((pregunta, posicion) => {
    const erroresPregunta = validarPregunta(pregunta)
    const id = pregunta && typeof pregunta.id === 'string' ? pregunta.id.trim() : null
    if (id && vistos.has(id)) erroresPregunta.push('El id está repetido en el archivo.')
    if (id) vistos.add(id)

    if (erroresPregunta.length > 0) {
      errores.push({ indice: posicion + 1, id, errores: erroresPregunta })
    } else {
      validas.push(pregunta)
      porNivel[pregunta.nivel] += 1
      const area = areaCanonica(pregunta.area)
      porArea[area] = (porArea[area] || 0) + 1
    }
  })

  return { ok: true, error: null, datos: { preguntas: lista }, validas, errores, porNivel, porArea }
}
