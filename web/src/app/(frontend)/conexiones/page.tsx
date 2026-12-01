import type { Metadata } from 'next'

import { ExploradorConexiones } from '@/components/conexiones/ExploradorConexiones'
import { leerPedido } from '@/lib/conexiones-reglas'
import { centroDe, centroObra, claveInicial } from '@/lib/conexiones'

// INBAL-333: Conexiones del acervo. Sustituye a "Fondos" del prototipo y no se administra en
// el panel: las conexiones salen de los datos de cada obra (artista, técnica, disciplina,
// década y acervo). /conexiones?obra=13157 abre centrada en esa obra (botón de la ficha).
export const metadata: Metadata = {
  title: 'Conexiones del acervo',
  description:
    'Explora cómo se enlaza cada obra con su artista, su técnica, su disciplina, su década y el museo que la resguarda.',
}

export default async function ConexionesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const pedido = leerPedido(await searchParams)
  let centro = pedido ? await centroDe(pedido) : null
  const aviso =
    pedido && !centro
      ? pedido.tipo === 'obra'
        ? 'No encontramos esa obra entre las publicadas; empezamos con otra.'
        : 'No encontramos obras publicadas con ese dato; empezamos con una obra.'
      : null
  if (!centro) {
    const clave = await claveInicial()
    centro = clave ? await centroObra(clave) : null
  }
  return <ExploradorConexiones inicial={centro} aviso={aviso} />
}
