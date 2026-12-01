// GET /obras/opciones?campo=artistas&q=velas: artistas, técnicas, disciplinas o periodos que
// contienen lo escrito, para el filtro de /obras. Sale de las facetas en caché, no de una
// consulta.
// Con `termino` en vez de `q`, el resto de la URL son los filtros activos de /obras y cada
// opción trae lo que quedaría con ellos (INBAL-340); las que quedan en 0 van al final.
import { leerFiltros } from '@/lib/filtros-obras'
import { normalizar } from '@/lib/normalizar'
import { facetas, facetasPara } from '@/lib/obras'

const CAMPOS = ['artistas', 'tecnicas', 'disciplinas', 'periodos'] as const

export async function GET(request: Request) {
  const p = new URL(request.url).searchParams
  const campo = p.get('campo') as (typeof CAMPOS)[number]
  if (!CAMPOS.includes(campo)) return Response.json([], { status: 400 })
  const termino = p.get('termino')
  const q = normalizar(termino ?? p.get('q') ?? '')
  const opciones = (termino != null ? await facetasPara(leerFiltros(p)) : await facetas())[campo]
  const coinciden = opciones.filter((o) => normalizar(o.etiqueta).includes(q))
  return Response.json(
    [...coinciden.filter((o) => o.total > 0), ...coinciden.filter((o) => o.total === 0)].slice(
      0,
      50,
    ),
  )
}
