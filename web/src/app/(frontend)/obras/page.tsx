import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'

import { ObrasExplorador } from '@/components/obras/ObrasExplorador'
import { ObraTarjeta } from '@/components/obras/ObraTarjeta'
import { Paginador } from '@/components/obras/Paginador'
import { RecordarListado } from '@/components/obras/VolverAObras'
import styles from '@/components/obras/obras.module.css'
import { JsonLd } from '@/components/JsonLd'
import { metadatosListado } from '@/lib/buscadores'
import { sitioPublico } from '@/lib/compartir'
import { jsonLdListadoObras } from '@/lib/datos-estructurados'
import { escribirFiltros, leerFiltros, paginaCorregida } from '@/lib/filtros-obras'
import { rutaListado } from '@/lib/volver-obras'
import { buscar, facetasPara, masFrecuentes, monumentosArtisticos, sugerencia } from '@/lib/obras'
import { obtenerSitio } from '@/lib/sitio'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

const DESCRIPCION =
  'Explora el patrimonio artístico nacional a través del acervo digitalizado de los museos del INBAL.'

// INBAL-345: cada búsqueda y filtro es otra URL; para los buscadores son /obras (ver
// metadatosListado: la paginación sin filtros sí se indexa).
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const filtros = leerFiltros(await searchParams)
  return {
    title: 'Obras',
    description: DESCRIPCION,
    ...metadatosListado('/obras', filtros),
  }
}

export default async function ObrasPage({ searchParams }: Props) {
  const crudos = await searchParams
  const filtros = leerFiltros(crudos)
  // Conteos con los filtros activos (INBAL-340).
  const [resultado, todas, { textos }] = await Promise.all([
    buscar(filtros),
    facetasPara(filtros),
    obtenerSitio(),
  ])
  // INBAL-342: una página que no existe o que no es número lleva a la última válida.
  const pagina = paginaCorregida(crudos.pagina, resultado.totalPages)
  if (pagina != null) {
    const qs = escribirFiltros({ ...filtros, pagina }).toString()
    redirect(qs ? `/obras?${qs}` : '/obras')
  }
  // INBAL-338: sin resultados, la búsqueda corregida si encuentra algo ("orosco" -> "Orozco").
  const quisiste = resultado.totalDocs === 0 ? await sugerencia(filtros) : null
  // Artistas y técnicas pueden ser miles: al navegador solo van las más frecuentes y
  // las elegidas; el resto se busca en /obras/opciones mientras se escribe.
  const facetas = {
    ...todas,
    artistas: masFrecuentes(todas.artistas, filtros.artistas),
    tecnicas: masFrecuentes(todas.tecnicas, filtros.tecnicas),
  }

  return (
    <>
      {/* INBAL-321: para que "Volver a Obras" de la ficha regrese a este listado. */}
      <RecordarListado ruta={rutaListado(filtros)} />
      {/* INBAL-345: el listado para buscadores, sin hasPart (cambia con cada búsqueda). */}
      <JsonLd datos={jsonLdListadoObras(sitioPublico(), DESCRIPCION)} />
      <div className={styles.hero}>
        <div className="wrap">
          <div className={styles.migas}>
            <Link href="/">Inicio</Link> &nbsp;›&nbsp; <b>Obras</b>
          </div>
          <div className={styles.cabeza}>
            <h1>{textos.entradaObrasTitulo}</h1>
            <p>
              {textos.entradaObrasTexto}, o consulta el{' '}
              <Link href="/artistas">índice de artistas</Link>.
            </p>
          </div>
        </div>
      </div>

      <ObrasExplorador
        filtros={filtros}
        facetas={facetas}
        monumentos={monumentosArtisticos(todas.artistas)}
        totalResultados={resultado.totalDocs}
        mostrando={resultado.docs.length}
      >
        {resultado.docs.length ? (
          <div className={styles.grid}>
            {resultado.docs.map((obra, i) => (
              <ObraTarjeta key={obra.id} obra={obra} prioridad={i < 4} lcp={i < 2} />
            ))}
          </div>
        ) : (
          <div className={styles.vacio}>
            <b>No encontramos obras con esos filtros</b>
            {quisiste ? (
              <span>
                ¿Quisiste decir{' '}
                <Link href={`/obras?${escribirFiltros({ ...filtros, q: quisiste, pagina: 1 })}`}>
                  {quisiste}
                </Link>
                ?
              </span>
            ) : (
              'Prueba quitando alguno o con otra búsqueda.'
            )}
          </div>
        )}
        <Paginador
          actual={filtros.pagina}
          totalPaginas={resultado.totalPages}
          href={(pagina) => {
            const qs = escribirFiltros({ ...filtros, pagina }).toString()
            return qs ? `/obras?${qs}` : '/obras'
          }}
        />
      </ObrasExplorador>
    </>
  )
}
