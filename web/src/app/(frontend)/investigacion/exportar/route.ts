// GET /investigacion/exportar: lotes de la exportación a Excel de la búsqueda avanzada
// (INBAL-328). El navegador pide los lotes uno tras otro y arma el .xlsx; así ninguna
// respuesta pasa de unos 2 MB y no hay tope: se exportan todos los resultados.
//
//   ?<filtros>&lote=N[&miniaturas=1]  página N (desde 0) con los filtros y el orden de la tabla
//   ?sel=13061,67575[&miniaturas=1]   obras seleccionadas, en ese orden
//
// Solo obras publicadas y datos públicos. Cada lote se guarda en la caché de Next (por
// búsqueda, lote y miniaturas) y se invalida con la etiqueta "obras" al guardar o importar.
import { unstable_cache } from 'next/cache'

import { ETIQUETA_OBRAS } from '@/hooks/revalidar'
import { esBot, MENSAJE_BOT } from '@/lib/botid'
import { TAMANOS_SITIO } from '@/lib/exportar/partes'
import { FORM_VACIO, leerInvestigacion } from '@/lib/filtros-investigacion'
import { loteInvestigacion, seleccionInvestigacion } from '@/lib/investigacion'

const lote = unstable_cache(loteInvestigacion, ['investigacion-exportar-lote'], {
  tags: [ETIQUETA_OBRAS],
})
const seleccion = unstable_cache(seleccionInvestigacion, ['investigacion-exportar-sel'], {
  tags: [ETIQUETA_OBRAS],
})

// Una búsqueda de toda la colección (~50 mil) con miniaturas son ~500 lotes.
const MAX_LOTE = 10_000

const error = (mensaje: string) => Response.json({ error: mensaje }, { status: 400 })

export async function GET(request: Request) {
  // Cada lote pasa por BotID: un bot podría pedirlos directo y bajar la colección entera.
  if (await esBot()) return Response.json({ error: MENSAJE_BOT }, { status: 403 })
  const url = new URL(request.url)
  const p = url.searchParams
  const miniaturas = p.get('miniaturas') === '1'
  const { porLote } = miniaturas ? TAMANOS_SITIO.conMiniaturas : TAMANOS_SITIO.sinMiniaturas
  const sitio = url.origin

  const sel = p.get('sel')
  if (sel != null) {
    // Claves de las obras: No. SIGROPAM o PE-XXXXX en las que no lo tienen (INBAL-330).
    const claves = [
      ...new Set(sel.split(',').filter((s) => /^(\d{1,20}|PE-\d{5})$/.test(s))),
    ]
    if (!claves.length || claves.length > porLote)
      return error(`Pide de 1 a ${porLote} obras seleccionadas por lote.`)
    return Response.json(await seleccion(claves, miniaturas, sitio))
  }

  const n = Number(p.get('lote'))
  if (!p.has('lote') || !Number.isInteger(n) || n < 0 || n > MAX_LOTE)
    return error('Lote inválido. Exporta desde Investigación > Búsqueda avanzada.')
  const estado = leerInvestigacion(p)
  return Response.json(
    await lote(estado.form ?? FORM_VACIO, estado.orden, n, porLote, miniaturas, sitio),
  )
}
