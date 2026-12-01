import type { Endpoint, PayloadRequest } from 'payload'

import { editaAcervo, revisaAcervo } from '../access/roles'

export type AccionRevision = 'enviar' | 'aprobar' | 'rechazar'
export type EstadoRevision = 'enviada' | 'aprobada' | 'rechazada'

type Id = number | string
type Obra = {
  publicada?: boolean | null
  revision?: EstadoRevision | null
  editadoPor?: unknown
  revisionAutores?: unknown
  propuesta?: unknown
}

// INBAL-322: qué hizo cada persona en lo que está en revisión. Crear la ficha cuenta mientras
// no se haya aprobado nunca: lo que se aprueba incluye esa captura. Publicar u ocultar no es
// participación: no cambia lo propuesto y queda aparte en el historial y la bitácora.
export type Participacion = 'creo' | 'edito' | 'envio'
export type Participante = { id: Id; como: Participacion[] }

type Datos = {
  revision: EstadoRevision
  revisionMotivo: string | null
  propuesta?: null
  revisionAutores?: Participante[]
}

// Con esta marca en req.context, el guardado que aplica una decisión no vuelve a pasar por
// las reglas de quien edita (la propuesta, los derechos): el endpoint ya las validó.
export const DECISION_REVISION = 'decisionRevision'

const idDe = (v: unknown): Id | null =>
  typeof v === 'number' || typeof v === 'string'
    ? v
    : v && typeof v === 'object' && 'id' in v
      ? (v as { id: Id }).id
      : null

const comoId = (a: Id): Id => (/^\d+$/.test(String(a)) ? Number(a) : a)
const ORDEN: Participacion[] = ['creo', 'edito', 'envio']

// Quiénes prepararon lo que está en revisión y qué hizo cada uno. Antes de INBAL-322 la lista
// guardaba solo ids (sin saber qué hizo cada quien). Solo si la lista está vacía (fichas en
// revisión de antes de la lista) cuenta quien la guardó por última vez; si hay lista, el
// último guardado puede ser solo publicar u ocultar y no vuelve autor a quien lo hizo.
export function participantesDeRevision(obra: Obra): Participante[] {
  const lista = Array.isArray(obra.revisionAutores) ? obra.revisionAutores : []
  const juntos = new Map<string, Set<Participacion>>()
  for (const entrada of lista) {
    const id = idDe(entrada)
    if (id === null) continue
    const como = juntos.get(String(id)) ?? new Set<Participacion>()
    const suyas =
      entrada && typeof entrada === 'object' && Array.isArray((entrada as Participante).como)
        ? (entrada as Participante).como
        : []
    for (const c of suyas) if (ORDEN.includes(c)) como.add(c)
    juntos.set(String(id), como)
  }
  const ultimo = idDe(obra.editadoPor)
  if (!juntos.size && ultimo !== null) juntos.set(String(ultimo), new Set())
  return [...juntos].map(([id, como]) => ({
    id: comoId(id),
    como: ORDEN.filter((c) => como.has(c)),
  }))
}

// Solo los ids: nadie aprueba ni devuelve lo que preparó.
export const autoresDeRevision = (obra: Obra): Id[] =>
  participantesDeRevision(obra).map((p) => p.id)

export const participacionDe = (obra: Obra, id: Id | null | undefined): Participacion[] | null =>
  participantesDeRevision(obra).find((p) => String(p.id) === String(id))?.como ?? null

export function sumarAutor(obra: Obra, id: Id, como: Participacion): Participante[] {
  const lista = participantesDeRevision({ revisionAutores: obra.revisionAutores })
  const suyo = lista.find((p) => String(p.id) === String(id))
  if (!suyo) return [...lista, { id, como: [como] }]
  if (!suyo.como.includes(como)) suyo.como = ORDEN.filter((c) => c === como || suyo.como.includes(c))
  return lista
}

const unir = (partes: string[]) =>
  partes.length < 2 ? partes.join('') : `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}`

// Por qué esta persona no puede decidir: qué hizo ella en lo que está en revisión.
export function motivoBloqueo(como: Participacion[], publicada: boolean): string {
  const partes: string[] = []
  if (como.includes('creo')) partes.push('creaste esta ficha')
  if (como.includes('edito')) {
    partes.push(
      publicada ? 'propusiste estos cambios' : partes.length ? 'la modificaste' : 'modificaste esta ficha',
    )
  }
  if (como.includes('envio')) {
    partes.push(partes.length ? 'la enviaste a revisión' : 'enviaste esta ficha a revisión')
  }
  const hecho = partes.length ? `Tú ${unir(partes)}.` : 'Tú preparaste estos cambios.'
  const creacion = como.includes('creo')
    ? ' Mientras la ficha no se apruebe por primera vez, haberla creado cuenta como cambio tuyo.'
    : ''
  return `${hecho}${creacion} Por eso no puedes aprobarla ni devolverla: lo hace otra persona responsable del acervo o el superadministrador.`
}

// Para el encabezado de la revisión: quién preparó qué, en tercera persona.
export function describirParticipante(como: Participacion[], publicada: boolean): string {
  const partes: string[] = []
  if (como.includes('creo')) partes.push('creó la ficha')
  if (como.includes('edito')) partes.push(publicada ? 'propuso cambios' : 'la modificó')
  if (como.includes('envio')) partes.push('la envió a revisión')
  return unir(partes)
}

const MAX_MOTIVO = 500

// Lo que un editor cambió en una obra publicada, con los valores que sigue viendo el público.
export type Propuesta = { cambios: Record<string, unknown>; base: Record<string, unknown> }

// Campos que cambian solos o que no son contenido de la obra.
export const SIN_REVISION = new Set([
  'id',
  'createdAt',
  'updatedAt',
  'busqueda',
  // Se calcula de lo publicado al guardar (INBAL-330).
  'clavePublica',
  'editadoPor',
  'revision',
  'revisionMotivo',
  'propuesta',
  'revisionAutores',
])

// Lo propuesto guarda relaciones como id. Si la consulta las pidió pobladas (la galería), se
// deja la publicada: un id suelto se vería como obra sin imagen.
export function aplicarPropuesta(doc: Record<string, unknown>, propuesta: Propuesta) {
  return Object.fromEntries(
    Object.entries(propuesta.cambios).filter(
      ([campo, valor]) =>
        !(typeof doc[campo] === 'object' && doc[campo] && typeof valor === 'number'),
    ),
  )
}

const igual = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

// Separa de un guardado del editor lo que cambió: se queda en la propuesta y `data` vuelve a
// los valores publicados, así el sitio no cambia hasta que un administrador apruebe. Se suma
// a la propuesta anterior; sin diferencias con lo publicado devuelve null. `enviados` son los
// campos que mandó el editor: Payload completa `data` con lo guardado, y sin distinguirlos un
// guardado parcial parecería regresar a lo publicado y borraría lo propuesto antes.
export function separarPropuesta(
  data: Record<string, unknown>,
  original: Record<string, unknown>,
  enviados: string[] = Object.keys(data),
): Propuesta | null {
  const previa = original.propuesta as Propuesta | null | undefined
  const publicado = { ...original, ...previa?.base }
  const cambios = { ...previa?.cambios }
  const base = { ...previa?.base }
  for (const campo of Object.keys(data)) {
    if (SIN_REVISION.has(campo)) continue
    if (enviados.includes(campo)) {
      if (igual(data[campo], publicado[campo])) {
        delete cambios[campo]
        delete base[campo]
      } else {
        cambios[campo] = data[campo]
        base[campo] = publicado[campo] ?? null
      }
    }
    data[campo] = publicado[campo]
  }
  return Object.keys(cambios).length ? { cambios, base } : null
}

// Qué cambia cada decisión, o por qué no se puede tomar. Aparte del endpoint para probar
// las reglas sin base de datos. `revisa` dice si su rol puede decidir en el acervo de la obra.
// Aprobar no publica: eso lo hace después el administrador de contenidos.
export function decidirRevision(
  accion: AccionRevision,
  obra: Obra,
  quien: { id: Id; revisa: boolean },
  motivo: string,
): { datos: Datos } | { error: string; status: number } {
  if (accion === 'enviar') {
    if (obra.publicada) return { error: 'La obra ya está publicada.', status: 409 }
    if (obra.revision === 'enviada') return { error: 'La obra ya está en revisión.', status: 409 }
    if (obra.revision === 'aprobada') {
      return { error: 'La obra ya está aprobada; falta que se publique.', status: 409 }
    }
    return {
      datos: {
        revision: 'enviada',
        revisionMotivo: null,
        revisionAutores: sumarAutor(obra, quien.id, 'envio'),
      },
    }
  }
  if (!quien.revisa) {
    return { error: 'Solo el responsable de su acervo puede aprobar o devolver.', status: 403 }
  }
  if (obra.revision !== 'enviada') return { error: 'La obra no está en revisión.', status: 409 }
  const propia = participacionDe(obra, quien.id)
  // Con propuesta aparte son cambios a lo publicado, aunque después se haya ocultado.
  if (propia) {
    return { error: motivoBloqueo(propia, Boolean(obra.publicada || obra.propuesta)), status: 403 }
  }
  if (accion === 'aprobar') {
    return {
      datos: { revision: 'aprobada', revisionMotivo: null, propuesta: null, revisionAutores: [] },
    }
  }
  if (!motivo) return { error: 'Escribe las observaciones para devolverla.', status: 400 }
  return {
    datos: {
      revision: 'rechazada',
      revisionMotivo: motivo.slice(0, MAX_MOTIVO),
      propuesta: null,
      // En una obra publicada se descarta lo propuesto: ya no hay autores pendientes. En una
      // oculta la ficha devuelta sigue siendo de quien la preparó.
      ...(obra.publicada ? { revisionAutores: [] } : {}),
    },
  }
}

// Único camino para decidir: el campo no se escribe por la API, así que nadie se aprueba a
// sí mismo con un PATCH. Pasa req para que la versión guarde quién decidió.
export const revisionObra: Endpoint = {
  path: '/:id/revision',
  method: 'post',
  handler: async (req: PayloadRequest) => {
    if (!req.user)
      return Response.json(
        { error: 'Tu sesión terminó. Entra de nuevo al panel.' },
        { status: 401 },
      )
    const id = Number(req.routeParams?.id)
    if (!Number.isInteger(id)) return Response.json({ error: 'id inválido' }, { status: 400 })
    const cuerpo = (await req.json?.().catch(() => null)) as {
      accion?: AccionRevision
      motivo?: unknown
    } | null
    const accion = cuerpo?.accion
    if (accion !== 'enviar' && accion !== 'aprobar' && accion !== 'rechazar') {
      return Response.json({ error: 'Acción inválida' }, { status: 400 })
    }
    const { payload } = req
    const obra = await payload.findByID({
      collection: 'obras',
      id,
      depth: 0,
      req,
      overrideAccess: false,
    })
    if (accion === 'enviar' && !editaAcervo(req.user, obra.museo)) {
      return Response.json(
        { error: 'Esa obra es de otro acervo; solo puedes revisar las del tuyo.' },
        { status: 403 },
      )
    }
    const motivo = typeof cuerpo?.motivo === 'string' ? cuerpo.motivo.trim() : ''
    const quien = { id: req.user.id, revisa: revisaAcervo(req.user, obra.museo) }
    const decision = decidirRevision(accion, obra, quien, motivo)
    if ('error' in decision) {
      return Response.json({ error: decision.error }, { status: decision.status })
    }
    // Aprobar aplica lo propuesto; hasta aquí el sitio seguía con lo publicado.
    const cambios = accion === 'aprobar' ? (obra.propuesta as Propuesta | null)?.cambios : null
    if (accion !== 'enviar') req.context = { ...req.context, [DECISION_REVISION]: true }
    await payload.update({
      collection: 'obras',
      id,
      data: { ...cambios, ...decision.datos },
      req,
    })
    return Response.json({ revision: decision.datos.revision })
  },
}
