import { ValidationError, type CollectionBeforeChangeHook } from 'payload'

import {
  editaAcervo,
  esSuperadmin,
  gestionaContenidos,
  trabajaEnAcervo,
  validaDerechos,
} from '../access/roles'
import {
  DECISION_REVISION,
  SIN_REVISION,
  sumarAutor,
  type Propuesta,
} from '../endpoints/revision-obra'

type Obra = Record<string, unknown>

// Derechos que dejan mostrar la imagen: solo quien valida derechos los confirma.
export const DERECHOS_CONFIRMADOS = new Set(['libre', 'autorizada'])

// Las relaciones llegan pobladas o como id según quién guarde.
const plano = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(plano)
  if (v && typeof v === 'object' && 'id' in v) return (v as { id: unknown }).id
  return v ?? null
}
const igual = (a: unknown, b: unknown) => JSON.stringify(plano(a)) === JSON.stringify(plano(b))

// Campos de la ficha que esta persona cambió de verdad en este guardado. `enviados` son los
// que mandó: Payload completa `data` con lo guardado.
export function camposCambiados(data: Obra, original: Obra, enviados: string[]): string[] {
  const propuesta = original.propuesta as Propuesta | null | undefined
  return enviados.filter(
    (c) =>
      c in data &&
      c !== 'publicada' &&
      !SIN_REVISION.has(c) &&
      !igual(data[c], original[c]) &&
      // Volver a mandar lo que ya estaba propuesto no es un cambio nuevo.
      !(propuesta && c in propuesta.cambios && igual(data[c], propuesta.cambios[c])),
  )
}

export type Regla = { path: string; message: string } | null

// Reglas de quién puede hacer qué con una obra (INBAL-292). Aparte del hook para probarlas
// sin base de datos. Devuelve el primer error o null; puede ajustar `data` (revisión, autores).
export function revisarPermisosObra(
  user: unknown,
  data: Obra,
  original: Obra,
  enviados: string[],
): Regla {
  const id = (user as { id: number | string }).id
  const cambiados = camposCambiados(data, original, enviados)

  // Confirmar derechos es un permiso aparte. Pasar a "Por confirmar" o "Restringida" no
  // abre nada y lo puede hacer cualquiera que edite la ficha.
  if (
    enviados.includes('derechos') &&
    DERECHOS_CONFIRMADOS.has(String(data.derechos)) &&
    cambiados.includes('derechos') &&
    !validaDerechos(user)
  ) {
    return {
      path: 'derechos',
      message: 'Solo una persona con validación de derechos puede confirmarlos.',
    }
  }

  // El administrador de contenidos publica u oculta; la ficha la edita su acervo. Si además
  // valida derechos, puede confirmarlos: es un permiso aparte del rol. Tampoco cuenta como
  // cambio de la ficha: el flujo es aprobar, validar derechos y publicar.
  const deFicha = cambiados.filter((c) => !(c === 'derechos' && validaDerechos(user)))
  if (!esSuperadmin(user) && !trabajaEnAcervo(user) && deFicha.length) {
    return {
      path: deFicha[0],
      message: 'Tu rol publica u oculta obras; la ficha la edita el personal de su acervo.',
    }
  }

  // Ni editar fuera de su acervo ni pasar una obra a otro acervo.
  if (
    trabajaEnAcervo(user) &&
    !editaAcervo(user, (data.museo ?? original.museo) as string | null)
  ) {
    return { path: 'museo', message: 'Ese acervo no está asignado a tu usuario.' }
  }

  const antes = Boolean(original.publicada)
  const despues = data.publicada === undefined ? antes : Boolean(data.publicada)
  if (antes !== despues) {
    if (!gestionaContenidos(user)) {
      return {
        path: 'publicada',
        message:
          'Solo el administrador de contenidos publica u oculta obras. Envía la obra a revisión.',
      }
    }
    if (despues && !esSuperadmin(user) && original.revision !== 'aprobada') {
      return {
        path: 'publicada',
        message: 'Solo se publican obras aprobadas por el responsable de su acervo.',
      }
    }
    // Con los derechos pendientes no se publica, tenga imagen o no (INBAL-314): primero los
    // valida quien tiene ese permiso. Las obras que ya estaban publicadas no cambian: la regla
    // aplica al pasar de oculta a publicada.
    const derechos = data.derechos ?? original.derechos
    if (despues && (!derechos || derechos === 'por-confirmar')) {
      return {
        path: 'derechos',
        message:
          'Los derechos de imagen están por confirmar. Antes de publicar, el responsable del acervo con permiso para validar derechos debe confirmarlos o marcarlos como restringidos.',
      }
    }
  }

  if (deFicha.length) {
    // Si se edita una obra ya aprobada (aún oculta), sus nuevos cambios vuelven a revisión.
    if (!antes && original.revision === 'aprobada') {
      data.revision = 'enviada'
      data.revisionMotivo = null
    }
    // Quien prepara lo que va a revisión no puede aprobarlo. En una obra publicada el
    // superadministrador edita directo (interviene) y no deja nada pendiente. Crear cuenta
    // aparte de modificar para explicar después por qué no puede aprobarla (INBAL-322).
    // Publicar u ocultar no llega aquí: no es un cambio de la ficha (camposCambiados).
    if (!antes || trabajaEnAcervo(user)) {
      data.revisionAutores = sumarAutor(original, id, original.id === undefined ? 'creo' : 'edito')
    }
  }
  return null
}

const ETIQUETAS: Record<string, string> = {
  publicada: 'Publicada en el sitio',
  derechos: 'Derechos de imagen',
  museo: 'Acervo',
}

export const permisosDeObra: CollectionBeforeChangeHook = ({ data, req, originalDoc }) => {
  // Los importadores (sin sesión) y la decisión que ya validó el endpoint no pasan por aquí.
  if (!req.user || req.context?.[DECISION_REVISION]) return data
  const enviados = Object.keys(req.data ?? data)
  const error = revisarPermisosObra(req.user, data, (originalDoc ?? {}) as Obra, enviados)
  // Con la traducción del panel y el nombre del campo: sin ellas Payload arma el aviso en
  // inglés ("The following field is invalid: publicada", INBAL-315).
  if (error)
    throw new ValidationError(
      {
        collection: 'obras',
        errors: [{ ...error, label: ETIQUETAS[error.path] ?? error.path }],
        req,
      },
      req.t,
    )
  return data
}
