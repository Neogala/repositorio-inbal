import type { Metadata } from 'next'
import Link from 'next/link'

import { ContactoCuradurias } from '@/components/investigacion/ContactoCuradurias'
import { HerramientasInvestigacion } from '@/components/investigacion/HerramientasInvestigacion'
import styles from '@/components/investigacion/investigacion.module.css'
import { Paginador } from '@/components/obras/Paginador'
import obrasStyles from '@/components/obras/obras.module.css'
import { listarAcervos } from '@/lib/acervos'
import { paginasDelSitio } from '@/lib/paginas'
import { AVISO_PRIVACIDAD } from '@/lib/paginas-pie'
import {
  escribirInvestigacion,
  leerInvestigacion,
  rangoInvertido,
} from '@/lib/filtros-investigacion'
import { buscarRegistros, indiceAutores } from '@/lib/investigacion'
import {
  etiquetaCortaMuseo,
  facetas as obtenerFacetas,
  SIN_PERIODO,
  ultimaActualizacion,
} from '@/lib/obras'
import { obtenerSitio } from '@/lib/sitio'

export const metadata: Metadata = {
  title: 'Investigación',
  description:
    'Búsqueda avanzada, citación, índice de autores, estado del repositorio y licencias de la Colección Digital INBAL.',
}

const MES = new Intl.DateTimeFormat('es-MX', {
  month: 'short',
  year: 'numeric',
  timeZone: 'America/Mexico_City',
})

export default async function InvestigacionPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const estado = leerInvestigacion(await searchParams)
  const [facetas, resultado, indice, { textos, investigacion }, actualizada, acervos, paginas] =
    await Promise.all([
      obtenerFacetas(),
      // INBAL-324: un rango de años invertido no se consulta; la página muestra el error.
      estado.form && !rangoInvertido(estado.form)
        ? buscarRegistros(estado.form, estado.orden, estado.pagina)
        : null,
      indiceAutores(estado.letra),
      obtenerSitio(),
      ultimaActualizacion(),
      listarAcervos(),
      paginasDelSitio(),
    ])
  const saltos = [
    ['busqueda', 'Búsqueda avanzada'],
    ['citacion', 'Citación'],
    ['autores', 'Índice'],
    ['metadatos', 'Metadatos'],
    ['licencias', 'Licencias'],
    ...(investigacion.enlaces.length ? [['recursos', 'Documentos']] : []),
    ['contacto', 'Contacto'],
  ]

  const opciones = {
    tecnica: facetas.tecnicas.map((o) => ({ valor: o.valor, etiqueta: o.etiqueta })),
    museo: facetas.museos.map((o) => ({ valor: o.valor, etiqueta: o.etiqueta })),
    disciplina: facetas.disciplinas.map((o) => ({ valor: o.valor, etiqueta: o.etiqueta })),
    // Investigación filtra por el texto del periodo: "Sin período" no es un valor (INBAL-356).
    periodo: facetas.periodos
      .filter((o) => o.valor !== SIN_PERIODO)
      .map((o) => ({ valor: o.valor, etiqueta: o.etiqueta })),
  }
  const maximo = Math.max(...facetas.museos.map((m) => m.total), 1)

  return (
    <>
      <div
        className={`${obrasStyles.hero} hero-investigacion`}
        style={
          investigacion.imagen
            ? {
                backgroundImage: `linear-gradient(90deg, rgba(10, 26, 21, 0.78) 0%, rgba(10, 26, 21, 0.45) 55%, rgba(10, 26, 21, 0.2) 100%), url(${JSON.stringify(investigacion.imagen)})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }
            : undefined
        }
      >
        <div className="wrap">
          <div className={obrasStyles.migas}>
            <Link href="/">Inicio</Link> &nbsp;›&nbsp; <b>Investigación</b>
          </div>
          <div className={obrasStyles.cabeza}>
            <h1>{textos.investigacionTitulo}</h1>
            <p>{textos.investigacionTexto}</p>
            <nav className={styles.saltos} aria-label="Secciones">
              {saltos.map(([id, t]) => (
                <a key={id} href={`#${id}`}>
                  {t}
                </a>
              ))}
            </nav>
          </div>
        </div>
      </div>

      <div className="wrap">
        <HerramientasInvestigacion
          estado={estado}
          registros={resultado?.registros ?? []}
          total={resultado?.total ?? 0}
          opciones={opciones}
          letras={indice.letras}
          autoresLetra={indice.autores}
          sitio={process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'}
          paginador={
            resultado && (
              <Paginador
                actual={estado.pagina}
                totalPaginas={resultado.paginas}
                href={(pagina) =>
                  `/investigacion?${escribirInvestigacion({ ...estado, pagina })}#busqueda`
                }
              />
            )
          }
        />

        <section className={styles.mod} id="metadatos">
          <div className={styles.modH}>
            <div className={styles.tituloFila}>
              <span className={styles.k}>04</span>
              <h2>{textos.investigacionEstadoTitulo}</h2>
            </div>
            <p>{textos.investigacionEstadoTexto}</p>
          </div>
          <div className={styles.cifras}>
            <div className={styles.cifra}>
              <b>{facetas.total.toLocaleString('es-MX')}</b>
              <span>Obras publicadas</span>
            </div>
            <div className={styles.cifra}>
              <b>{facetas.conImagen.toLocaleString('es-MX')}</b>
              <span>Con imagen</span>
            </div>
            <div className={styles.cifra}>
              <b>{facetas.museos.length}</b>
              <span>Acervos</span>
            </div>
            <div className={styles.cifra}>
              <b>{actualizada ? MES.format(new Date(actualizada)).replace('.', '') : '—'}</b>
              <span>Última actualización</span>
            </div>
          </div>
          <div className={styles.cobertura}>
            {facetas.museos.map((m) => (
              <div key={m.valor} className={styles.covFila}>
                <span>{etiquetaCortaMuseo(m.valor)}</span>
                <span className={styles.covBarra}>
                  <i style={{ width: `${Math.round((m.total / maximo) * 100)}%` }} />
                </span>
                <span style={{ textAlign: 'right', color: 'var(--gris)' }}>{m.total}</span>
              </div>
            ))}
          </div>
          <p className={styles.nota}>{textos.investigacionEstadoNota}</p>
        </section>

        <section className={styles.mod} id="licencias">
          <div className={styles.modH}>
            <div className={styles.tituloFila}>
              <span className={styles.k}>05</span>
              <h2>{textos.investigacionLicenciasTitulo}</h2>
            </div>
            <p>{textos.investigacionLicenciasTexto}</p>
          </div>
          <div className={styles.licencias}>
            <div className={styles.licencia}>
              <span className={`${styles.pill} ${styles.dp}`}>Dominio público</span>
              <h3>{textos.investigacionLibreTitulo}</h3>
              <p>{textos.investigacionLibreTexto}</p>
            </div>
            <div className={styles.licencia}>
              <span className={`${styles.pill} ${styles.dr}`}>Derechos reservados</span>
              <h3>{textos.investigacionReservadosTitulo}</h3>
              <p>{textos.investigacionReservadosTexto}</p>
            </div>
          </div>
          <p className={styles.nota}>{textos.investigacionLicenciasNota}</p>
        </section>

        {investigacion.enlaces.length > 0 && (
          <section className={styles.mod} id="recursos">
            <div className={styles.modH}>
              <div className={styles.tituloFila}>
                <span className={styles.k}>06</span>
                <h2>{textos.investigacionRecursosTitulo}</h2>
              </div>
              <p>{textos.investigacionRecursosTexto}</p>
            </div>
            <ul className={styles.recursos}>
              {investigacion.enlaces.map((l) => {
                const externo = /^https?:/.test(l.enlace)
                return (
                  <li key={l.enlace + l.etiqueta}>
                    <a
                      href={l.enlace}
                      {...(externo ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                    >
                      <b>{l.etiqueta}</b>
                      {l.descripcion && <span>{l.descripcion}</span>}
                    </a>
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        <section className={styles.mod} id="contacto">
          <div className={styles.modH}>
            <div className={styles.tituloFila}>
              <span className={styles.k}>{investigacion.enlaces.length ? '07' : '06'}</span>
              <h2>{textos.investigacionContactoTitulo}</h2>
            </div>
            <p>{textos.investigacionContactoTexto}</p>
          </div>
          <ContactoCuradurias
            acervos={acervos.map((a) => ({ valor: a.slug, nombre: a.nombre }))}
            privacidad={textos.investigacionContactoPrivacidad}
            avisoUrl={
              paginas.some((p) => p.slug === AVISO_PRIVACIDAD && p.publicada)
                ? `/${AVISO_PRIVACIDAD}`
                : null
            }
          />
        </section>
      </div>
    </>
  )
}
