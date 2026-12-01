'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type FormEvent } from 'react'

import { LIMITES_CONTACTO, type CampoContacto } from '@/lib/contacto'

import styles from './investigacion.module.css'

type Opcion = { valor: string; nombre: string }
type Errores = Partial<Record<CampoContacto, string>>

const ORDEN: CampoContacto[] = ['nombre', 'correo', 'acervo', 'obra', 'mensaje', 'privacidad']

// INBAL-309: formulario de contacto con curadurías. Envía a /api/consultas/enviar; la
// confirmación sale solo cuando el servidor acepta la consulta. Si algo falla, el texto se
// queda en el formulario para reintentar.
export function ContactoCuradurias({
  acervos,
  privacidad,
  avisoUrl,
}: {
  acervos: Opcion[]
  privacidad: string
  /** Liga al aviso de privacidad integral (INBAL-37), si está publicado. */
  avisoUrl?: string | null
}) {
  const [errores, setErrores] = useState<Errores>({})
  const [estado, setEstado] = useState<{
    tipo: 'listo' | 'enviando' | 'ok' | 'error'
    texto?: string
  }>({
    tipo: 'listo',
  })
  // Hora en que se abrió: un envío en menos de unos segundos no es de una persona.
  const abierto = useRef(0)
  useEffect(() => {
    abierto.current = Date.now()
  }, [])
  const form = useRef<HTMLFormElement>(null)

  const enfocarPrimerError = (e: Errores) => {
    const primero = ORDEN.find((c) => e[c])
    if (primero) form.current?.querySelector<HTMLElement>(`[name="${primero}"]`)?.focus()
  }

  async function enviar(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault()
    if (estado.tipo === 'enviando') return
    const f = new FormData(ev.currentTarget)
    const cuerpo = {
      nombre: String(f.get('nombre') ?? ''),
      correo: String(f.get('correo') ?? ''),
      acervo: String(f.get('acervo') ?? ''),
      obra: String(f.get('obra') ?? ''),
      mensaje: String(f.get('mensaje') ?? ''),
      privacidad: f.get('privacidad') === 'si',
      sitio: String(f.get('sitio') ?? ''),
      abierto: abierto.current,
    }
    setEstado({ tipo: 'enviando' })
    try {
      const r = await fetch('/api/consultas/enviar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cuerpo),
      })
      const j = (await r.json().catch(() => ({}))) as {
        mensaje?: string
        error?: string
        errores?: Errores
      }
      if (r.ok) {
        setErrores({})
        setEstado({ tipo: 'ok', texto: j.mensaje ?? 'Recibimos tu consulta.' })
        form.current?.reset()
        abierto.current = Date.now()
        return
      }
      const e = j.errores ?? {}
      setErrores(e)
      setEstado({
        tipo: 'error',
        texto: j.error ?? 'No pudimos enviar tu consulta. Intenta de nuevo.',
      })
      enfocarPrimerError(e)
    } catch {
      setEstado({
        tipo: 'error',
        texto:
          'No pudimos enviar tu consulta; revisa tu conexión e intenta de nuevo. Tu texto sigue aquí.',
      })
    }
  }

  // Al corregir un campo se quita su aviso.
  const limpiar = (c: CampoContacto) => errores[c] && setErrores({ ...errores, [c]: undefined })

  const props = (c: CampoContacto) => ({
    id: `contacto-${c}`,
    name: c,
    'aria-invalid': errores[c] ? true : undefined,
    'aria-describedby': errores[c] ? `contacto-${c}-error` : undefined,
    onInput: () => limpiar(c),
  })
  const error = (c: CampoContacto) =>
    errores[c] ? (
      <span className={styles.campoError} id={`contacto-${c}-error`}>
        {errores[c]}
      </span>
    ) : null

  return (
    <>
      <form ref={form} className={styles.contacto} onSubmit={enviar} noValidate>
        <div className={styles.campo}>
          <label htmlFor="contacto-nombre">Nombre</label>
          <input
            {...props('nombre')}
            type="text"
            autoComplete="name"
            maxLength={LIMITES_CONTACTO.nombre}
            required
          />
          {error('nombre')}
        </div>
        <div className={styles.campo}>
          <label htmlFor="contacto-correo">Correo electrónico</label>
          <input
            {...props('correo')}
            type="email"
            autoComplete="email"
            maxLength={LIMITES_CONTACTO.correo}
            required
          />
          {error('correo')}
        </div>
        <div className={styles.campo}>
          <label htmlFor="contacto-acervo">Acervo</label>
          <select {...props('acervo')} defaultValue="" onChange={() => limpiar('acervo')} required>
            <option value="">Selecciona un acervo…</option>
            {acervos.map((a) => (
              <option key={a.valor} value={a.valor}>
                {a.nombre}
              </option>
            ))}
          </select>
          {error('acervo')}
        </div>
        <div className={styles.campo}>
          <label htmlFor="contacto-obra">
            Obra o No. SIGROPAM <span className={styles.opcional}>(opcional)</span>
          </label>
          <input {...props('obra')} type="text" maxLength={LIMITES_CONTACTO.obra} />
          {error('obra')}
        </div>
        <div className={`${styles.campo} ${styles.full}`}>
          <label htmlFor="contacto-mensaje">Tu consulta</label>
          <textarea {...props('mensaje')} maxLength={LIMITES_CONTACTO.mensaje} required />
          {error('mensaje')}
        </div>
        {/* Campo trampa: las personas no lo ven; los programas que llenan todo, sí. */}
        <div className={styles.trampa} aria-hidden="true">
          <label htmlFor="contacto-sitio">Sitio web</label>
          <input id="contacto-sitio" name="sitio" type="text" tabIndex={-1} autoComplete="off" />
        </div>
        <div className={`${styles.full} ${styles.privacidad}`}>
          <label className={styles.casilla}>
            <input
              {...props('privacidad')}
              type="checkbox"
              value="si"
              onChange={() => limpiar('privacidad')}
            />
            <span>Acepto el aviso de privacidad.</span>
          </label>
          {(privacidad || avisoUrl) && (
            <p className={styles.avisoPrivacidad}>
              {privacidad}
              {avisoUrl && (
                <>
                  {privacidad ? ' ' : ''}
                  <Link href={avisoUrl}>Consulta el aviso de privacidad integral.</Link>
                </>
              )}
            </p>
          )}
          {error('privacidad')}
        </div>
        <div className={styles.full}>
          <button
            className={`${styles.btn} ${styles.primary}`}
            type="submit"
            disabled={estado.tipo === 'enviando'}
            aria-busy={estado.tipo === 'enviando'}
          >
            {estado.tipo === 'enviando' ? 'Enviando…' : 'Enviar consulta'}
          </button>
        </div>
      </form>
      <p
        className={`${styles.nota} ${estado.tipo === 'error' ? styles.notaError : ''} ${estado.tipo === 'ok' ? styles.notaOk : ''}`}
        role={estado.tipo === 'error' ? 'alert' : 'status'}
      >
        {estado.texto ?? ''}
      </p>
    </>
  )
}
