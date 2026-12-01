// INBAL-333: lo que pide Conexiones del acervo desde el navegador.
// GET /conexiones/datos?obra=13157                     centro en una obra
// GET /conexiones/datos?relacion=autor&valor=Frida...  centro en un atributo
// GET /conexiones/datos?q=fridas                       coincidencias para el buscador
// Sale de la caché de Next con la etiqueta "obras" (lib/conexiones.ts); sin caché de CDN para
// que una obra oculta en el panel deje de aparecer en cuanto se invalida, como la ficha.
import { leerPedido } from '@/lib/conexiones-reglas'
import { buscarCentros, centroDe } from '@/lib/conexiones'

export async function GET(request: Request) {
  const p = new URL(request.url).searchParams
  const q = p.get('q')
  if (q != null) return Response.json(await buscarCentros(q.trim().slice(0, 120)))
  const pedido = leerPedido(p)
  if (!pedido) return Response.json({ error: 'Falta la obra o el atributo.' }, { status: 400 })
  const centro = await centroDe(pedido)
  if (!centro) {
    return Response.json({ error: 'No encontramos esa obra o atributo.' }, { status: 404 })
  }
  return Response.json(centro)
}
