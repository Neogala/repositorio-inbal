import Image from 'next/image'
import Link from 'next/link'

import { Difuminado } from '@/components/Difuminado'
import { etiquetaCortaMuseo, imagenDe, type ObraResumen } from '@/lib/obras'
import styles from './obras.module.css'

// prioridad: se precarga (primeras filas); lcp: además se pide antes que lo demás.
export function ObraTarjeta({
  obra,
  prioridad = false,
  lcp = false,
}: {
  obra: ObraResumen
  prioridad?: boolean
  lcp?: boolean
}) {
  const img = imagenDe(obra, 'miniatura')

  return (
    <Link className={styles.tarjeta} href={`/obras/${obra.clavePublica}`}>
      <div className={styles.arte}>
        {obra.disciplina && <span className={styles.etiquetaTipo}>{obra.disciplina}</span>}
        {img ? (
          <>
            <Difuminado src={img.vistaPrevia} />
            <Image
              src={img.src}
              alt={img.alt}
              width={img.width}
              height={img.height}
              sizes="(max-width: 640px) 50vw, 260px"
              preload={prioridad}
              fetchPriority={lcp ? 'high' : undefined}
            />
          </>
        ) : (
          <span className={styles.sinImagen}>Imagen no disponible</span>
        )}
      </div>
      <div className={styles.meta}>
        <b>{obra.titulo}</b>
        <span className={styles.autor}>{obra.autor}</span>
        <span className={styles.museo}>
          <span>{etiquetaCortaMuseo(obra.museo)}</span>
          <span className={styles.anio}>{obra.fechaTexto}</span>
        </span>
      </div>
    </Link>
  )
}
