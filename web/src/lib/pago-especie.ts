// No. de Pago en Especie (INBAL-330): identificador institucional opcional de la obra, aparte
// del No. SIGROPAM. Se guarda como texto "PE-" y cinco dígitos (PE-00125) para conservar los
// ceros. Lo usan el formulario del panel, la carga por Excel y el importador de terminal.

export const PREFIJO_PAGO_ESPECIE = 'PE-'
export const DIGITOS_PAGO_ESPECIE = 5
export const FORMATO_PAGO_ESPECIE = /^PE-\d{5}$/
export const EJEMPLO_PAGO_ESPECIE = 'PE-00125'

export const MENSAJE_PAGO_ESPECIE =
  'El No. de Pago en Especie lleva PE- y cinco dígitos, por ejemplo PE-00125.'

// Sin espacios y en mayúsculas; vacío es null (la obra no es de Pago en Especie).
export function normalizarPagoEspecie(valor: unknown): string | null {
  const t = String(valor ?? '')
    .replace(/\s+/g, '')
    .toUpperCase()
  return t || null
}

// true si está vacío o completo; si no, el mensaje para quien lo captura.
export function validarPagoEspecie(valor: unknown): true | string {
  const v = normalizarPagoEspecie(valor)
  if (v == null || FORMATO_PAGO_ESPECIE.test(v)) return true
  const digitos = v.replace(/^PE-?/, '')
  if (/^\d*$/.test(digitos) && digitos.length < DIGITOS_PAGO_ESPECIE)
    return `El No. de Pago en Especie está incompleto: lleva cinco dígitos después de PE-, por ejemplo ${EJEMPLO_PAGO_ESPECIE}.`
  return MENSAJE_PAGO_ESPECIE
}

// Parte numérica que se captura en el panel, con el prefijo fijo a la vista. Acepta que se
// pegue el identificador completo ("PE-00125") y deja solo los dígitos.
export const digitosPagoEspecie = (valor: unknown) =>
  String(valor ?? '')
    .trim()
    .replace(/^pe-?/i, '')
    .replace(/\D/g, '')
    .slice(0, DIGITOS_PAGO_ESPECIE)

// Lo que guarda el campo a partir de lo capturado después del prefijo.
export const pagoEspecieDeDigitos = (digitos: string) =>
  digitos ? `${PREFIJO_PAGO_ESPECIE}${digitos}` : null

// En una obra sin No. SIGROPAM (INBAL-330) el No. de Pago en Especie es obligatorio.
export const MENSAJE_PE_OBLIGATORIO =
  'Esta obra no tiene No. SIGROPAM: escribe su No. de Pago en Especie, que la identifica.'

// Vania (12 nov): el mensaje dice que el número ya está registrado en otra obra.
export const mensajePagoOcupado = (
  valor: string,
  otra: { sigropam?: string | null; titulo?: string | null },
) =>
  otra.sigropam
    ? `El No. de Pago en Especie ${valor} ya está registrado en otra obra (No. SIGROPAM ${otra.sigropam}).`
    : `El No. de Pago en Especie ${valor} ya está registrado en otra obra${otra.titulo ? ` («${otra.titulo}»)` : ''}.`
