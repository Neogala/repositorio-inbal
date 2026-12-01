import type { Obra } from '@/payload-types'
import type { Metadata } from 'next'
import { draftMode } from 'next/headers'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { CarruselRelacionadas } from '@/components/obras/CarruselRelacionadas'
import { ObraTarjeta } from '@/components/obras/ObraTarjeta'
import { VolverAObras } from '@/components/obras/VolverAObras'
import { ImagenesObra } from '@/components/obras/ImagenesObra'
import { AccionesFicha } from '@/components/obras/VisorObra'
import styles from '@/components/obras/ficha.module.css'
import { identificadorDe } from '@/lib/clave-obra'
import { textoMedidas } from '@/lib/medidas'
import { acervoPorClave } from '@/lib/acervos'
import { idImagen } from '@/lib/relacionadas'
import { urlInsercion } from '@/lib/video'
import { metadatosObra, sitioPublico, urlPublicaObra } from '@/lib/compartir'
import { obtenerSitio } from '@/lib/sitio'
import { JsonLd } from '@/components/JsonLd'
import { jsonLdMigas, jsonLdObra } from '@/lib/datos-estructurados'
import {
  documentosDeObra,
  imagenDe,
  localizacionDe,
  imagenesFicha,
  nombreMuseo,
  obtener,
  relacionadas,
} from '@/lib/obras'

// El segmento se llama sigropam por las URLs de siempre, pero es la clave pública de la obra:
// su No. SIGROPAM o, si no tiene, su No. de Pago en Especie (/obras/PE-00125, INBAL-330).
type Props = { params: Promise<{ sigropam: string }> }

const TEXTO_DERECHOS: Record<NonNullable<Obra['derechos']>, string> = {
  libre: 'Dominio público',
  autorizada: 'Uso autorizado por el INBAL',
  restringida: 'Derechos reservados; imagen no disponible',
  'por-confirmar': 'Derechos por confirmar; imagen no disponible',
}

// INBAL-54: la ficha se genera en la primera visita y queda en la caché de la CDN (ISR),
// como las curadurías: sin esto cada visita se volvía a armar en el servidor. Guardar en
// el panel la invalida (hooks/revalidar.ts) y la vista previa (draftMode) se salta la caché.
export async function generateStaticParams() {
  return []
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { sigropam: clave } = await params
  const { isEnabled: vistaPrevia } = await draftMode()
  const obra = await obtener(clave, vistaPrevia)
  if (!obra) return { title: 'Obra no encontrada' }
  const acervo = await acervoPorClave(obra.museo)
  // INBAL-297: vista previa al compartir (Open Graph y Twitter Card) con la URL pública del
  // ambiente. La imagen solo si la obra está publicada y sus derechos permiten mostrarla.
  return metadatosObra({
    // INBAL-330: una obra sin SIGROPAM se comparte con su clave pública (No. de Pago en Especie).
    sigropam: obra.clavePublica ?? identificadorDe(obra).valor,
    titulo: obra.titulo,
    datos: [obra.autor, obra.fechaTexto, obra.tecnica, acervo?.nombre ?? nombreMuseo(obra.museo)],
    imagen: obra.publicada ? imagenDe(obra, 'ficha') : null,
  })
}

export default async function ObraPage({ params }: Props) {
  const { sigropam: clave } = await params
  const { isEnabled: vistaPrevia } = await draftMode()
  const obra = await obtener(clave, vistaPrevia)
  if (!obra) notFound()
  const id = identificadorDe(obra)
  const liga = encodeURIComponent(obra.clavePublica ?? id.valor)

  const imagenes = imagenesFicha(obra)
  const [otras, acervo, documentos, localizacion] = await Promise.all([
    // INBAL-343: solo los campos que relacionan; son también la llave de la caché.
    relacionadas({
      id: obra.id,
      titulo: obra.titulo,
      autor: obra.autor,
      museo: obra.museo,
      fondo: obra.fondo,
      tecnica: obra.tecnica,
      periodo: obra.periodo,
      imagen: idImagen(obra),
    }),
    acervoPorClave(obra.museo),
    // En la vista previa de una obra oculta el visitante no ve sus documentos: no se listan.
    obra.publicada ? documentosDeObra(obra.id) : Promise.resolve([]),
    // INBAL-300: la localización es interna salvo que el INBAL decida publicarla.
    obra.publicada
      ? obtenerSitio().then((s) => (s.fichaLocalizacion ? localizacionDe(obra.id) : null))
      : Promise.resolve(null),
  ])
  const museo = acervo?.nombre ?? nombreMuseo(obra.museo)

  const filas: [string, React.ReactNode][] = [
    ['Fecha de la obra', <b key="f">{obra.fechaTexto || 'Sin fecha'}</b>],
    ['Técnica', obra.tecnica],
    ['Disciplina', obra.disciplina],
    ['Dimensiones', obra.dimensiones || textoMedidas(obra)],
    ['Periodo', obra.periodo],
    ['Fondo', obra.fondo],
    ['Localización', localizacion],
    [
      'Acervo',
      acervo ? (
        <Link key="a" href={`/acervos/${acervo.slug}`}>
          {museo}
        </Link>
      ) : (
        museo
      ),
    ],
    [
      id.etiqueta,
      <span key="s" className={styles.inv}>
        {id.valor}
      </span>,
    ],
    ['Licencia', TEXTO_DERECHOS[obra.derechos ?? 'por-confirmar']],
  ]

  const video = obra.video ? urlInsercion(obra.video) : null
  const sitio = sitioPublico()

  return (
    <div className="wrap">
      {/* INBAL-345: datos para buscadores, solo de obras publicadas (no de la vista previa). */}
      {obra.publicada && (
        <JsonLd
          datos={jsonLdObra(
            {
              url: urlPublicaObra(obra.clavePublica ?? id.valor),
              titulo: obra.titulo,
              autor: obra.autor,
              autorVida: obra.autorVida,
              descripcion: obra.descripcion,
              anioInicio: obra.anioInicio,
              anioFin: obra.anioFin,
              fechaAproximada: obra.fechaAproximada,
              disciplina: obra.disciplina,
              tecnica: obra.tecnica,
              altoCm: obra.altoCm,
              anchoCm: obra.anchoCm,
              profundidadCm: obra.profundidadCm,
              identificador: id,
              derechos: obra.derechos,
              textoDerechos: TEXTO_DERECHOS[obra.derechos ?? 'por-confirmar'],
              imagen: imagenDe(obra, 'ficha'),
              museo: { nombre: museo, url: acervo ? `${sitio}/acervos/${acervo.slug}` : null },
            },
            sitio,
          )}
        />
      )}
      {obra.publicada && (
        <JsonLd
          datos={jsonLdMigas(
            [{ nombre: 'Inicio', ruta: '/' }, { nombre: 'Obras', ruta: '/obras' }, { nombre: obra.titulo }],
            sitio,
          )}
        />
      )}
      {vistaPrevia && (
        <div className={styles.vistaPrevia} role="status">
          <span>
            <b>Vista previa del panel.</b>{' '}
            {obra.publicada
              ? 'Esta obra está publicada; así la ve el público.'
              : 'Esta obra está oculta: el público todavía no la ve.'}
          </span>
          <a href={`/vista-previa?salir=1&clave=${liga}`}>
            Salir de la vista previa
          </a>
        </div>
      )}
      <div className={styles.migas}>
        {/* INBAL-321: "Obras" regresa al último listado, igual que "Volver a Obras". */}
        <Link href="/">Inicio</Link> &nbsp;›&nbsp; <VolverAObras>Obras</VolverAObras> &nbsp;›&nbsp;{' '}
        <b>{obra.titulo}</b>
      </div>
      {/* INBAL-321: regresa al listado con su búsqueda y filtros, resuelto en el navegador. */}
      <VolverAObras className={styles.volver} />

      <div className={styles.detalle}>
        <div>
          {imagenes.length ? (
            <ImagenesObra imagenes={imagenes} sinOptimizar={vistaPrevia && !obra.publicada} />
          ) : (
            <div className={styles.sinImagen}>Imagen no disponible para esta obra</div>
          )}
          <AccionesFicha
            titulo={obra.titulo}
            url={urlPublicaObra(obra.clavePublica ?? id.valor)}
            // La vista previa del panel puede ser de una obra oculta: el PDF es solo público.
            pdf={obra.publicada ? `/obras/${liga}/pdf` : undefined}
            cita={[
              `${obra.autor}. ${obra.titulo}, ${obra.fechaTexto || 'sin fecha'}.`,
              obra.tecnica && `${obra.tecnica}.`,
              `${museo}, ${id.etiqueta} ${id.valor}.`,
              'Colección Digital INBAL.',
            ]
              .filter(Boolean)
              .join(' ')}
          />
          {video && (
            <div className={styles.video}>
              <iframe
                src={video}
                title={`Video de ${obra.titulo}`}
                loading="lazy"
                allow="fullscreen; picture-in-picture"
                referrerPolicy="strict-origin-when-cross-origin"
              />
            </div>
          )}
        </div>

        <aside className={styles.ficha}>
          <h1 className={styles.titulo}>{obra.titulo}</h1>
          <p className={styles.autor}>
            {obra.autor}
            {obra.autorVida && <span className={styles.vida}> ({obra.autorVida})</span>}
          </p>
          <dl>
            {filas
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k} className={styles.fila}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
          </dl>
          {/* INBAL-333: debajo de Licencia, como en el prototipo. Una obra oculta (vista previa
              del panel) no tiene conexiones públicas. */}
          {obra.publicada && (
            <Link className={styles.conexiones} href={`/conexiones?obra=${liga}`}>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="3" />
                <circle cx="4" cy="5" r="2" />
                <circle cx="20" cy="5" r="2" />
                <circle cx="4" cy="19" r="2" />
                <circle cx="20" cy="19" r="2" />
                <path d="M5.6 6.3 9.8 10M18.4 6.3 14.2 10M5.6 17.7 9.8 14M18.4 17.7 14.2 14" />
              </svg>
              Conexiones
            </Link>
          )}
        </aside>
      </div>

      {obra.descripcion?.trim() && (
        <section className={styles.curatorial} aria-labelledby="descripcion-curatorial">
          <h2 id="descripcion-curatorial">Descripción curatorial</h2>
          <p>{obra.descripcion}</p>
        </section>
      )}

      {documentos.length > 0 && (
        <section className={styles.documentos} aria-labelledby="documentos">
          <h2 id="documentos">Documentos</h2>
          <ul>
            {documentos.map((d) => (
              <li key={d.url}>
                <a href={d.url} target="_blank" rel="noopener noreferrer">
                  <b>{d.titulo}</b>
                  <span>
                    PDF · {Math.max(1, Math.round(d.tamano / 1024)).toLocaleString('es-MX')} KB
                  </span>
                </a>
                {d.descripcion && <p>{d.descripcion}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {otras.length > 0 && (
        <section className={styles.relacionadas} aria-labelledby="relacionadas">
          <h2 id="relacionadas">Obras relacionadas</h2>
          <CarruselRelacionadas>
            {otras.map((o) => (
              <ObraTarjeta key={o.id} obra={o} />
            ))}
          </CarruselRelacionadas>
        </section>
      )}
    </div>
  )
}
