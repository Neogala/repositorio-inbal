'use client'

import { toast, useAuth, useDocumentInfo, useFormFields, useFormModified } from '@payloadcms/ui'
import { useEffect, useRef, useState } from 'react'

import { editaAcervo, revisaAcervo } from '@/access/roles'
import { campoVisible, etiquetaObra, mostrarValor } from '@/lib/campos-obra'
import type { Preparo } from '@/endpoints/historial-obra'
import {
  describirParticipante,
  motivoBloqueo,
  participacionDe,
  type AccionRevision,
  type EstadoRevision,
  type Participacion,
  type Propuesta,
} from '@/endpoints/revision-obra'

// La imagen propuesta se guarda como id: al administrador le sirve verla, no el número.
function Miniatura({ id }: { id: unknown }) {
  const [src, setSrc] = useState<string | null>(null)

  useEffect(() => {
    if (typeof id !== 'number') return
    let vigente = true
    fetch(`/api/media/${id}?depth=0`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => vigente && setSrc(m?.sizes?.miniatura?.url ?? m?.url ?? null))
      .catch(() => {})
    return () => {
      vigente = false
    }
  }, [id])

  if (!src) return <small>{mostrarValor(id)}</small>
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="inbal-propuesta__miniatura" src={src} alt="" />
}

async function pedirRevision(id: unknown, accion: AccionRevision, motivo: string) {
  const r = await fetch(`/api/obras/${id}/revision`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accion, motivo }),
  })
  if (!r.ok) throw new Error((await r.json()).error)
  // El formulario trae el estado anterior: se recarga para mostrar el nuevo.
  window.location.reload()
}

// "Propuestos por Ana (propuso cambios)" o "Preparada por Ana (creó la ficha) y Luis (la
// modificó y la envió a revisión)". Quien solo publicó u ocultó no aparece (INBAL-322).
// `cambios`: hay propuesta aparte de lo publicado, aunque la obra ya se haya ocultado.
function quienesPrepararon(prepararon: Preparo[], cambios: boolean) {
  if (!prepararon.length) return ''
  const nombres = prepararon.map((p) => {
    const que = describirParticipante(p.como, cambios)
    return que ? `${p.nombre} (${que})` : p.nombre
  })
  const lista =
    nombres.length < 2 ? nombres[0] : `${nombres.slice(0, -1).join(', ')} y ${nombres.at(-1)}`
  return `${cambios ? 'Propuestos por' : 'Preparada por'} ${lista}. `
}

// Panel arriba de la ficha, lo primero que ve el responsable del acervo: qué se propone
// contra lo publicado, quién lo propuso y la decisión. Si él mismo preparó los cambios, no
// puede decidir: lo ve, pero sin botones y con lo que hizo él (el servidor también lo impide).
function DecisionObra({ propia }: { propia: Participacion[] | null }) {
  const { id, lastUpdateTime } = useDocumentInfo()
  const modificada = useFormModified()
  const campos = useFormFields(([f]) => ({
    publicada: f.publicada?.value as boolean | undefined,
    propuesta: f.propuesta?.value as Propuesta | null | undefined,
  }))
  const [prepararon, setPrepararon] = useState<Preparo[]>([])
  const [motivo, setMotivo] = useState('')
  const [rechazando, setRechazando] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!id) return
    const control = new AbortController()
    fetch(`/api/obras/${id}/historial`, { credentials: 'include', signal: control.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setPrepararon(Array.isArray(d?.prepararon) ? d.prepararon : []))
      .catch(() => {})
    return () => control.abort()
  }, [id, lastUpdateTime])

  async function decidir(accion: AccionRevision) {
    setEnviando(true)
    setError('')
    try {
      await pedirRevision(id, accion, motivo)
    } catch (e) {
      setError((e as Error).message || 'No se pudo guardar. Intenta de nuevo.')
      setEnviando(false)
    }
  }

  const { propuesta, publicada } = campos
  return (
    <section className="inbal-propuesta" aria-label="Decisión de revisión">
      <h3>{publicada ? 'Cambios por aprobar' : 'Obra por aprobar'}</h3>
      <p>
        {quienesPrepararon(prepararon, Boolean(publicada || propuesta))}
        {publicada
          ? 'El sitio no cambia hasta que se aprueben.'
          : 'Si la apruebas, queda lista para que el administrador de contenidos la publique.'}
      </p>
      {propuesta && (
        <table>
          <thead>
            <tr>
              <th scope="col">Campo</th>
              <th scope="col">Publicado</th>
              <th scope="col">Propuesto</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(propuesta.cambios)
              .filter(([campo]) => campoVisible(campo))
              .map(([campo, valor]) => (
              <tr key={campo}>
                <th scope="row">{etiquetaObra(campo)}</th>
                {campo === 'imagen' ? (
                  <>
                    <td>
                      <Miniatura id={propuesta.base[campo]} />
                    </td>
                    <td>
                      <Miniatura id={valor} />
                    </td>
                  </>
                ) : (
                  <>
                    <td>
                      <del>{mostrarValor(propuesta.base[campo])}</del>
                    </td>
                    <td>
                      <ins>{mostrarValor(valor)}</ins>
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {modificada && <p>Guarda tus cambios antes de continuar.</p>}
      {error && <p role="alert">{error}</p>}
      {propia ? (
        <p>{motivoBloqueo(propia, Boolean(publicada || propuesta))}</p>
      ) : rechazando ? (
        <>
          <label htmlFor="inbal-motivo">Observaciones para quien la preparó</label>
          <textarea
            id="inbal-motivo"
            rows={3}
            maxLength={500}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          />
          <div className="inbal-propuesta__acciones">
            <button
              type="button"
              className="inbal-btn inbal-btn--primario"
              disabled={enviando || !motivo.trim()}
              onClick={() => decidir('rechazar')}
            >
              Devolver con observaciones
            </button>
            <button
              type="button"
              className="inbal-btn"
              disabled={enviando}
              onClick={() => setRechazando(false)}
            >
              Cancelar
            </button>
          </div>
        </>
      ) : (
        <div className="inbal-propuesta__acciones">
          <button
            type="button"
            className="inbal-btn inbal-btn--primario"
            disabled={enviando || modificada}
            onClick={() => decidir('aprobar')}
          >
            {publicada ? 'Aprobar cambios' : 'Aprobar ficha'}
          </button>
          <button
            type="button"
            className="inbal-btn"
            disabled={enviando || modificada}
            onClick={() => setRechazando(true)}
          >
            Devolver
          </button>
        </div>
      )}
    </section>
  )
}

// Franja arriba de la ficha, visible también en celular: qué pasa con los cambios de esta
// obra. Con data-espera, custom.scss oculta el "Se actualizó con éxito" de Payload, que haría
// creer que ya salió al sitio, y queda solo este aviso.
export function AvisoRevision() {
  const { user } = useAuth()
  const { lastUpdateTime, isTrashed } = useDocumentInfo()
  const campos = useFormFields(([f]) => ({
    publicada: f.publicada?.value as boolean | undefined,
    revision: f.revision?.value as EstadoRevision | null | undefined,
    motivo: f.revisionMotivo?.value as string | null | undefined,
    museo: f.museo?.value as string | undefined,
    revisionAutores: f.revisionAutores?.value,
    editadoPor: f.editadoPor?.value,
  }))
  const revisor = revisaAcervo(user, campos.museo)
  // Qué hizo esta persona en lo que está en revisión; null si no participó (INBAL-322).
  const propia = participacionDe(campos, user?.id)
  const esAutor = propia !== null
  const guardado = `${campos.revision}-${lastUpdateTime}`
  const previo = useRef(guardado)

  useEffect(() => {
    if (previo.current === guardado) return
    previo.current = guardado
    // Guardar no cambia de página: avisa al menú para que su contador no espere.
    window.dispatchEvent(new Event('inbal:revision'))
    // Solo a quien preparó los cambios: publicar u ocultar no los vuelve suyos.
    if (!esAutor || campos.revision !== 'enviada') return
    // Id fijo: el estado y la fecha pueden llegar en dos renders.
    toast.info('Tus cambios se guardaron y esperan la aprobación del responsable del acervo.', {
      id: 'aviso-revision',
    })
  }, [revisor, esAutor, campos.revision, guardado])

  if (campos.revision === 'rechazada') {
    return (
      <p className="inbal-revision" role="status">
        El responsable del acervo devolvió esta ficha con observaciones: {campos.motivo}. Puedes
        corregirla, guardar y enviarla de nuevo.
      </p>
    )
  }
  if (campos.revision === 'aprobada' && !campos.publicada) {
    return (
      <p className="inbal-revision" role="status">
        Ficha aprobada. Falta que el administrador de contenidos la publique. Si la editas, vuelve a
        revisión.
      </p>
    )
  }
  if (campos.revision !== 'enviada') return null
  // INBAL-249: en la papelera no se aprueba ni se rechaza; primero se restaura.
  if (revisor && !isTrashed) return <DecisionObra propia={propia} />
  return (
    <p className="inbal-revision" role="status" data-espera>
      {campos.publicada
        ? `${esAutor ? 'Tus cambios esperan' : 'Hay cambios que esperan'} la aprobación del responsable del acervo. El sitio sigue mostrando la versión anterior; no saldrán hasta que se aprueben.`
        : 'Esta obra espera la aprobación del responsable de su acervo.'}
    </p>
  )
}

// Barra lateral de una obra: quien la prepara la manda a revisión y ve en qué va. La decisión
// del responsable está en DecisionObra.
export function RevisionObra() {
  const { id, isTrashed } = useDocumentInfo()
  const { user } = useAuth()
  const modificada = useFormModified()
  const campos = useFormFields(([f]) => ({
    publicada: f.publicada?.value as boolean | undefined,
    revision: f.revision?.value as EstadoRevision | null | undefined,
    motivoGuardado: f.revisionMotivo?.value as string | null | undefined,
    museo: f.museo?.value as string | undefined,
    revisionAutores: f.revisionAutores?.value,
    editadoPor: f.editadoPor?.value,
  }))
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')

  const revisor = revisaAcervo(user, campos.museo)
  const enRevision = campos.revision === 'enviada'
  const aprobada = campos.revision === 'aprobada' && !campos.publicada
  const puedeEnviar =
    !campos.publicada && !enRevision && !aprobada && editaAcervo(user, campos.museo)
  // INBAL-249: en la papelera es de solo lectura; primero se restaura.
  if (!id || isTrashed || (enRevision && revisor)) return null
  if (!enRevision && !puedeEnviar && !aprobada && campos.revision !== 'rechazada') return null

  async function enviar() {
    setEnviando(true)
    setError('')
    try {
      await pedirRevision(id, 'enviar', '')
    } catch (e) {
      setError((e as Error).message || 'No se pudo guardar. Intenta de nuevo.')
      setEnviando(false)
    }
  }

  return (
    <div className="inbal-usos inbal-usos--verde inbal-decision">
      <p className="inbal-usos__titulo">Revisión</p>
      {enRevision && (
        <p className="inbal-usos__nota">
          {campos.publicada
            ? `${participacionDe(campos, user?.id) ? 'Tus cambios esperan' : 'Los cambios propuestos esperan'} aprobación. El sitio sigue mostrando la versión anterior.`
            : 'En revisión. El responsable de su acervo la aprueba o la devuelve.'}
        </p>
      )}
      {aprobada && <p className="inbal-usos__nota">Aprobada. Falta que la publique contenidos.</p>}
      {campos.revision === 'rechazada' && (
        <p className="inbal-usos__nota">Devuelta: {campos.motivoGuardado}</p>
      )}
      {modificada && puedeEnviar && (
        <p className="inbal-usos__nota">Guarda tus cambios antes de continuar.</p>
      )}
      {error && <p className="inbal-usos__nota">{error}</p>}
      {puedeEnviar && (
        <button
          type="button"
          className="inbal-btn inbal-btn--primario"
          disabled={enviando || modificada}
          onClick={enviar}
        >
          Enviar a revisión
        </button>
      )}
    </div>
  )
}
