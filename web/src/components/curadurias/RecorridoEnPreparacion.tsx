import Image from 'next/image'
import Link from 'next/link'

import type { Recorrido } from '@/lib/curadurias'
import styles from './recorrido.module.css'

// Curaduría sin capítulos: misma portada del recorrido con sus datos del panel.
// Al agregarle capítulos, la página pasa sola al recorrido completo.
export function RecorridoEnPreparacion({ recorrido }: { recorrido: Recorrido }) {
  return (
    <>
      <div className={`wrap ${styles.volverBarra}`}>
        <Link className={styles.volver} href="/curadurias">
          ← Volver a Curadurías
        </Link>
      </div>

      <section className={styles.portada}>
        {recorrido.portada && (
          <Image src={recorrido.portada} alt={recorrido.titulo} fill sizes="100vw" preload fetchPriority="high" />
        )}
        <div className={styles.portadaVelo} />
        <div className={`wrap ${styles.portadaTexto}`}>
          <span className="lbl">Recorrido en preparación</span>
          <h1>{recorrido.titulo}</h1>
          <p className={styles.sub}>{recorrido.subtitulo}</p>
          <div className={styles.datos}>{recorrido.curador}</div>
          <div className={styles.acciones}>
            <Link className={styles.comenzar} href="/curadurias">
              Ver otras curadurías →
            </Link>
          </div>
        </div>
      </section>
    </>
  )
}
