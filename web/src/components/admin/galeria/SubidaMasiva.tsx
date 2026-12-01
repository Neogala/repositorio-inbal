'use client'

// Subida de varias imágenes a la vez. Si el archivo se llama como la obra
// (<ACERVO>_<No. SIGROPAM>, p. ej. MAM_10494.jpg; sin No. SIGROPAM, MAM_PE-00125.jpg o
// PE-00125.jpg, INBAL-330) se asigna sola a esa obra, siempre que la obra no tenga ya una imagen.
import { ErrorSubida } from '@/lib/subir-imagen'
import { errorArchivoImagen, LIMITE_IMAGEN_MB } from '@/lib/limites-imagen'
import { toast, useUploadHandlers } from '@payloadcms/ui'
import { useEffect, useRef, useState } from 'react'

import { claveDeArchivo } from '@/lib/clave-obra'
import { ayudaFallos, motivoFallo, sinAcceso } from '@/lib/errores-subida'

type Estado = 'pendiente' | 'subiendo' | 'asignada' | 'subida' | 'ya-estaba' | 'ya-tenia' | 'error'

type Renglon = { nombre: string; estado: Estado; detalle?: string }

const TEXTO: Record<Estado, string> = {
  pendiente: 'En espera',
  subiendo: 'Subiendo…',
  asignada: 'Asignada',
  subida: 'Subida',
  'ya-estaba': 'Ya estaba subida',
  'ya-tenia': 'Subida; la obra ya tenía imagen',
  error: 'Error',
}

// Mismo nombre y mismo tamaño: es el archivo de una carga anterior. Así, al repetir una carga
// interrumpida solo se sube lo que falta.
async function yaSubida(archivo: File) {
  const nombre = encodeURIComponent(archivo.name)
  const r = await fetch(
    `/api/media?where[filename][equals]=${nombre}&where[filesize][equals]=${archivo.size}&limit=1&depth=0`,
    { credentials: 'include' },
  )
  return r.ok ? (await r.json()).docs?.[0] : undefined
}

export function SubidaMasiva({ alTerminar }: { alTerminar: () => void }) {
  const { getUploadHandler } = useUploadHandlers()
  const trabajando = useRef(false)
  const [renglones, setRenglones] = useState<Renglon[]>([])
  const [arrastrando, setArrastrando] = useState(false)
  const entrada = useRef<HTMLInputElement>(null)
  const ocupado = renglones.some((r) => r.estado === 'pendiente' || r.estado === 'subiendo')
  const conError = renglones.filter((r) => r.estado === 'error').length

  // Salir a media carga la interrumpe: el navegador pregunta antes.
  useEffect(() => {
    if (!ocupado) return
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', avisar)
    return () => window.removeEventListener('beforeunload', avisar)
  }, [ocupado])

  // Soltar archivos en cualquier parte de la galería.
  useEffect(() => {
    let profundidad = 0
    const conArchivos = (e: DragEvent) => e.dataTransfer?.types.includes('Files')
    const entrar = (e: DragEvent) => {
      if (!conArchivos(e)) return
      profundidad++
      setArrastrando(true)
    }
    const salir = () => {
      profundidad = Math.max(0, profundidad - 1)
      if (profundidad === 0) setArrastrando(false)
    }
    const sobre = (e: DragEvent) => conArchivos(e) && e.preventDefault()
    const soltar = (e: DragEvent) => {
      if (!conArchivos(e)) return
      e.preventDefault()
      profundidad = 0
      setArrastrando(false)
      const archivos = [...(e.dataTransfer?.files ?? [])].filter((f) => f.type.startsWith('image/'))
      if (archivos.length) subir(archivos)
    }
    window.addEventListener('dragenter', entrar)
    window.addEventListener('dragleave', salir)
    window.addEventListener('dragover', sobre)
    window.addEventListener('drop', soltar)
    return () => {
      window.removeEventListener('dragenter', entrar)
      window.removeEventListener('dragleave', salir)
      window.removeEventListener('dragover', sobre)
      window.removeEventListener('drop', soltar)
    }
  })

  const marcar = (i: number, cambio: Partial<Renglon>) =>
    setRenglones((prev) => prev.map((r, j) => (j === i ? { ...r, ...cambio } : r)))

  async function subir(archivos: File[]) {
    if (trabajando.current) {
      toast.error(
        'Hay una subida en curso. Estos archivos no se añadieron; vuelve a soltarlos cuando termine el lote.',
      )
      return
    }
    trabajando.current = true
    // Una carga nueva reemplaza el resumen anterior. Mientras trabaja, se avisa sin abrir otro bucle.
    const inicio = 0
    const nuevos = archivos.map((f) => ({ nombre: f.name, estado: 'pendiente' as const }))
    setRenglones(nuevos)

    let asignadas = 0
    let fallidas = 0
    let omitidas = 0
    for (const [k, archivo] of archivos.entries()) {
      const i = inicio + k
      marcar(i, { estado: 'subiendo' })
      let status: number | undefined
      try {
        const error = errorArchivoImagen(archivo)
        if (error) throw new ErrorSubida(error, 400)
        const clave = claveDeArchivo(archivo.name)
        const obra = clave
          ? (
              await fetch(`/api/obras?where[clavePublica][equals]=${clave}&limit=1&depth=0`, {
                credentials: 'include',
              }).then((r) => r.json())
            ).docs?.[0]
          : null

        const existente = await yaSubida(archivo)
        const datos = new FormData()
        // El handler envía los bytes a Storage; Payload recibe solo la referencia.
        const handler = getUploadHandler({ collectionSlug: 'media' })
        if (!existente && handler) {
          let filename = archivo.name
          const clientUploadContext = await handler({
            file: archivo,
            updateFilename: (nombre) => {
              filename = nombre
            },
          })
          datos.append(
            'file',
            JSON.stringify({
              clientUploadContext,
              collectionSlug: 'media',
              filename,
              mimeType: archivo.type,
              size: archivo.size,
            }),
          )
        } else datos.append('file', archivo)
        datos.append(
          '_payload',
          JSON.stringify({
            alt: obra ? `${obra.titulo}, ${obra.autor}` : archivo.name.replace(/\.[^.]+$/, ''),
          }),
        )
        let doc = existente
        if (doc) omitidas++
        else {
          const r = await fetch('/api/media', {
            method: 'POST',
            body: datos,
            credentials: 'include',
          })
          if (!r.ok) {
            status = r.status
            throw new Error()
          }
          doc = (await r.json()).doc
        }

        if (obra && !obra.imagen) {
          const asignacion = await fetch(`/api/obras/${obra.id}`, {
            method: 'PATCH',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ imagen: doc.id }),
          })
          if (!asignacion.ok) {
            fallidas++
            marcar(i, {
              estado: 'error',
              detalle: `Subida, pero no se asignó a ${obra.titulo}. ${motivoFallo(asignacion.status)}`,
            })
            continue
          }
          asignadas++
          marcar(i, { estado: 'asignada', detalle: obra.titulo })
        } else if (existente) {
          marcar(i, { estado: 'ya-estaba', detalle: obra?.titulo })
        } else if (obra) {
          marcar(i, { estado: 'ya-tenia', detalle: obra.titulo })
        } else {
          marcar(i, {
            estado: 'subida',
            detalle: clave
              ? `No hay obra con ${clave.startsWith('PE-') ? 'ese No. de Pago en Especie' : 'ese No. SIGROPAM'}`
              : undefined,
          })
        }
      } catch (error) {
        if (error instanceof ErrorSubida) status = error.status
        fallidas++
        marcar(i, {
          estado: 'error',
          detalle: `No se guardó. ${error instanceof ErrorSubida ? error.message : motivoFallo(status)}`,
        })
        if (sinAcceso(status)) {
          for (let j = k + 1; j < archivos.length; j++) {
            fallidas++
            marcar(inicio + j, {
              estado: 'error',
              detalle: 'No se intentó. Entra de nuevo al panel.',
            })
          }
          break
        }
      }
    }
    trabajando.current = false
    alTerminar()
    if (fallidas) {
      toast.error(`${fallidas} de ${archivos.length} con error. Revisa el resumen.`)
      return
    }
    const subidas = archivos.length - omitidas
    toast.success(
      `${subidas === 1 ? '1 imagen subida' : `${subidas} imágenes subidas`}` +
        (omitidas ? `, ${omitidas} ya estaba${omitidas === 1 ? '' : 'n'}` : '') +
        (asignadas ? `, ${asignadas} asignada${asignadas === 1 ? '' : 's'} a su obra` : ''),
    )
  }

  return (
    <>
      <button
        type="button"
        className="inbal-btn"
        onClick={() => entrada.current?.click()}
        disabled={ocupado}
        title={`Hasta ${LIMITE_IMAGEN_MB} MB por imagen. También puedes arrastrarlas a la página.`}
      >
        Subir varias
      </button>
      <input
        ref={entrada}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const archivos = [...(e.target.files ?? [])]
          if (archivos.length) subir(archivos)
          e.target.value = ''
        }}
      />

      {arrastrando && (
        <div className="inbal-soltar" aria-hidden="true">
          <div>
            <b>Suelta las imágenes para subirlas</b>
            <span>Si se llaman como la obra (MAM_10494.jpg) se asignan solas.</span>
          </div>
        </div>
      )}

      {renglones.length > 0 && (
        <div className="inbal-subidas" role="status">
          <div className="inbal-subidas__cabeza">
            <b>{ocupado ? 'Subiendo imágenes…' : 'Subida terminada'}</b>
            {!ocupado && (
              <button type="button" onClick={() => setRenglones([])}>
                Cerrar
              </button>
            )}
          </div>
          <ul>
            {renglones.map((r, i) => (
              <li key={i} data-estado={r.estado}>
                <span className="inbal-subidas__nombre">{r.nombre}</span>
                <span className="inbal-subidas__estado">
                  {TEXTO[r.estado]}
                  {r.detalle ? ` · ${r.detalle}` : ''}
                </span>
              </li>
            ))}
          </ul>
          {!ocupado && conError > 0 && (
            <p className="inbal-subidas__ayuda">{ayudaFallos(conError, renglones.length)}</p>
          )}
        </div>
      )}
    </>
  )
}
