// Textos del panel en español con mayúscula solo al inicio de la oración.
// Payload trae muchos en estilo de título del inglés ("Forzar Desbloqueo", "Nueva
// Contraseña", "Contraer Todo"); el resto del panel escribe como se escribe en español.

// Nombres propios que conservan su mayúscula aunque vayan a media oración.
const NOMBRES_PROPIOS = new Set(['Payload', 'INBAL', 'SIGROPAM', 'Excel'])

const PALABRA_CAPITAL = /^([¿¡("'«]*)([A-ZÁÉÍÓÚÑ][a-záéíóúñü]+)(.*)$/

export function aOracion(texto: string): string {
  const partes = texto.split(/(\s+)/)
  let inicio = true
  return partes
    .map((parte) => {
      if (!parte || /^\s+$/.test(parte)) return parte
      let salida = parte
      const m = PALABRA_CAPITAL.exec(parte)
      if (!inicio && m && !NOMBRES_PROPIOS.has(m[2])) {
        salida = m[1] + m[2].toLowerCase() + m[3]
      }
      inicio = /[.!?:]["')»]*$/.test(parte)
      return salida
    })
    .join('')
}

type Arbol = { [clave: string]: string | Arbol }

/** Aplica aOracion a todas las cadenas de un árbol de traducciones. */
export function textosEnOracion<T extends Arbol>(arbol: T): T {
  const salida: Arbol = {}
  for (const [clave, valor] of Object.entries(arbol)) {
    salida[clave] = typeof valor === 'string' ? aOracion(valor) : textosEnOracion(valor)
  }
  return salida as T
}

/** Mezcla profunda: lo de `encima` gana. */
export function mezclarTextos<T extends Arbol>(base: T, encima: Arbol): T {
  const salida: Arbol = { ...base }
  for (const [clave, valor] of Object.entries(encima)) {
    const previo = salida[clave]
    salida[clave] =
      typeof valor === 'object' && typeof previo === 'object'
        ? mezclarTextos(previo, valor)
        : valor
  }
  return salida as T
}
