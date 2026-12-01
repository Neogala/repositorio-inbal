import type { CollectionAfterChangeHook } from 'payload'

import { nombreDeRol, TODOS_LOS_ACERVOS } from '../access/roles'

type Usuario = {
  id?: number | string
  email?: string
  nombre?: string | null
  rol?: string | null
  acervo?: string | null
  validaDerechos?: boolean | null
  exportaExcel?: boolean | null
  activo?: boolean | null
}

const acervo = (v: unknown) =>
  v === TODOS_LOS_ACERVOS ? 'Todos los acervos' : typeof v === 'string' && v ? v : 'Sin acervo'
const si = (v: unknown) => (v ? 'Sí' : 'No')
const activa = (v: unknown) => (v === false ? 'Desactivada' : 'Activa')

// Qué cambió en los permisos de una cuenta, en palabras. Vacío si no cambió nada de eso.
export function resumenPermisos(doc: Usuario, previo: Usuario | null): string {
  if (!previo) {
    return [
      `Alta con rol ${nombreDeRol(doc.rol)}`,
      `Acervo: ${acervo(doc.acervo)}`,
      `Valida derechos: ${si(doc.validaDerechos)}`,
      `Exporta a Excel: ${si(doc.exportaExcel)}`,
    ].join('\n')
  }
  const lineas: string[] = []
  if (doc.rol !== previo.rol) {
    lineas.push(`Rol: ${nombreDeRol(previo.rol)} → ${nombreDeRol(doc.rol)}`)
  }
  if ((doc.acervo || null) !== (previo.acervo || null)) {
    lineas.push(`Acervo: ${acervo(previo.acervo)} → ${acervo(doc.acervo)}`)
  }
  if (Boolean(doc.validaDerechos) !== Boolean(previo.validaDerechos)) {
    lineas.push(`Valida derechos: ${si(previo.validaDerechos)} → ${si(doc.validaDerechos)}`)
  }
  if (Boolean(doc.exportaExcel) !== Boolean(previo.exportaExcel)) {
    lineas.push(`Exporta a Excel: ${si(previo.exportaExcel)} → ${si(doc.exportaExcel)}`)
  }
  if ((doc.activo !== false) !== (previo.activo !== false)) {
    lineas.push(`Cuenta: ${activa(previo.activo)} → ${activa(doc.activo)}`)
  }
  return lineas.join('\n')
}

// Dentro de la misma transacción (req): si la bitácora falla, el cambio tampoco se guarda.
// Sin sesión (scripts como crear:admin) no hay quién registrar.
export const registrarPermisos: CollectionAfterChangeHook = async ({
  doc,
  previousDoc,
  operation,
  req,
}) => {
  if (!req.user) return doc
  const resumen = resumenPermisos(doc, operation === 'create' ? null : (previousDoc ?? null))
  if (!resumen) return doc
  const yo = req.user as Usuario
  await req.payload.create({
    collection: 'bitacora',
    data: {
      accion: 'permisos',
      cuenta: doc.nombre ? `${doc.nombre} (${doc.email})` : doc.email,
      usuario: yo.id as number,
      usuarioNombre: yo.nombre || yo.email || null,
      resumen,
    },
    req,
  })
  return doc
}
