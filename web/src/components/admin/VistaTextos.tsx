'use client'

// Vista previa de "Textos del sitio": muestra dónde aparece cada texto y cambia mientras
// se escribe. El campo con el cursor se resalta aquí; un clic aquí lleva a su campo.
import { useFormFields } from '@payloadcms/ui'
import { useEffect, useState, type ReactNode } from 'react'

import { TEXTOS_SITIO } from '@/lib/textos-sitio'

type Clave = keyof typeof TEXTOS_SITIO
type Valores = Record<string, { value?: unknown } | undefined>

function useVista() {
  const campos = useFormFields(([f]) => f) as Valores
  const [activo, setActivo] = useState<string | null>(null)

  useEffect(() => {
    const alEnfocar = (e: FocusEvent) => {
      const id = (e.target as HTMLElement).id ?? ''
      setActivo(id.startsWith('field-') ? id.slice('field-'.length) : null)
    }
    document.addEventListener('focusin', alEnfocar)
    return () => document.removeEventListener('focusin', alEnfocar)
  }, [])

  const leer = (ruta: string) => {
    const v = campos[ruta]?.value
    return typeof v === 'string' ? v : ''
  }

  // Vacío: el sitio usa el texto original, y la vista previa también.
  const texto = (c: Clave, Etiqueta: 'em' | 'span' = 'span') => (
    <Etiqueta
      className="inbal-vista__texto"
      data-activo={activo === c || undefined}
      onClick={() => document.getElementById(`field-${c}`)?.focus()}
    >
      {leer(c) || TEXTOS_SITIO[c]}
    </Etiqueta>
  )

  return { texto, leer, campos }
}

function Vista({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <aside className="inbal-vista" aria-label={`Vista previa: ${titulo}`}>
      <p className="inbal-vista__titulo">{titulo}</p>
      {children}
      <p className="inbal-vista__nota">Da clic en un texto para ir a su campo.</p>
    </aside>
  )
}

export function VistaPortada() {
  const { texto } = useVista()
  return (
    <Vista titulo="Así se ve en la portada">
      <div className="inbal-vista__verde">
        <small>
          {texto('portadaCeja')}
        </small>
        <h4>
          {texto('portadaLinea1')} {texto('portadaLinea2', 'em')}
          <br />
          {texto('portadaLinea3')}
        </h4>
      </div>
      <p className="inbal-vista__ayuda">Al terminar la animación de obras aparece:</p>
      <div className="inbal-vista__papel">
        <h5>
          {texto('portadaFraseTitulo')}
        </h5>
        <p>
          {texto('portadaFraseTexto')}
        </p>
      </div>
    </Vista>
  )
}

export function VistaBloques() {
  const { texto } = useVista()
  const bloque = (ceja: Clave, titulo?: Clave) => (
    <div className="inbal-vista__bloque">
      <small>{texto(ceja)}</small>
      {titulo && <h5>{texto(titulo)}</h5>}
    </div>
  )
  return (
    <Vista titulo="Bloques en el orden del inicio">
      {bloque('accesosCeja', 'accesosTitulo')}
      {bloque('curaduriaCeja')}
      {bloque('destacadasCeja', 'destacadasTitulo')}
      <p className="inbal-vista__enlace">
        {texto('destacadasEnlace')} →
      </p>
      {bloque('acervosCeja', 'acervosTitulo')}
      {bloque('recursosCeja', 'recursosTitulo')}
    </Vista>
  )
}

export function VistaEntradas() {
  const { texto } = useVista()
  const entrada = (titulo: Clave, parrafo: Clave) => (
    <div className="inbal-vista__verde inbal-vista__verde--entrada">
      <h4>{texto(titulo)}</h4>
      <p>{texto(parrafo)}</p>
    </div>
  )
  return (
    <Vista titulo="Encabezado de cada sección">
      {entrada('entradaObrasTitulo', 'entradaObrasTexto')}
      {entrada('entradaAcervosTitulo', 'entradaAcervosTexto')}
      {entrada('entradaCuraduriasTitulo', 'entradaCuraduriasTexto')}
    </Vista>
  )
}

export function VistaInvestigacion() {
  const { texto } = useVista()
  const modulo = (titulo: Clave, parrafo: Clave) => (
    <div className="inbal-vista__bloque">
      <h5>{texto(titulo)}</h5>
      <p>{texto(parrafo)}</p>
    </div>
  )
  return (
    <Vista titulo="Así se lee Investigación">
      <div className="inbal-vista__verde inbal-vista__verde--entrada">
        <h4>{texto('investigacionTitulo')}</h4>
        <p>{texto('investigacionTexto')}</p>
      </div>
      <p className="inbal-vista__ayuda">Después del buscador, la citación y el índice:</p>
      {modulo('investigacionEstadoTitulo', 'investigacionEstadoTexto')}
      {modulo('investigacionLicenciasTitulo', 'investigacionLicenciasTexto')}
      <div className="inbal-vista__papel">
        <h5>{texto('investigacionLibreTitulo')}</h5>
        <p>{texto('investigacionLibreTexto')}</p>
        <h5>{texto('investigacionReservadosTitulo')}</h5>
        <p>{texto('investigacionReservadosTexto')}</p>
      </div>
      {modulo('investigacionRecursosTitulo', 'investigacionRecursosTexto')}
      {modulo('investigacionContactoTitulo', 'investigacionContactoTexto')}
    </Vista>
  )
}

export function VistaMenuPie() {
  const { texto, leer, campos } = useVista()
  const indices = (prefijo: string) =>
    [
      ...new Set(
        Object.keys(campos).flatMap((k) => {
          const m = k.match(new RegExp(`^${prefijo.replaceAll('.', '\\.')}\\.(\\d+)\\.`))
          return m ? [Number(m[1])] : []
        }),
      ),
    ].sort((a, b) => a - b)

  return (
    <Vista titulo="Menú y pie de todas las páginas">
      <nav className="inbal-vista__menu">
        {indices('menu').map((i) => (
          <span key={i}>{leer(`menu.${i}.etiqueta`)}</span>
        ))}
      </nav>
      <div className="inbal-vista__pie">
        <p>
          {texto('pieFrase')}
        </p>
        <div className="inbal-vista__columnas">
          {indices('pieColumnas').map((i) => (
            <div key={i}>
              <b>{leer(`pieColumnas.${i}.titulo`)}</b>
              {indices(`pieColumnas.${i}.enlaces`).map((j) => (
                <span key={j}>{leer(`pieColumnas.${i}.enlaces.${j}.etiqueta`)}</span>
              ))}
            </div>
          ))}
        </div>
        <small>
          {texto('pieLegal')}
        </small>
      </div>
    </Vista>
  )
}
