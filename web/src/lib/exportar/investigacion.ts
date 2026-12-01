// Exportación a Excel de la búsqueda avanzada de Investigación (INBAL-328). Las mismas
// columnas que la tabla (antes el CSV) más la liga a la ficha y, opcional, la miniatura de la
// imagen principal en la columna «Imagen». Solo datos públicos: los arma el servidor desde
// obras publicadas. Funciones puras.
import type { RegistroInvestigacion } from '../filtros-investigacion'
import { hojaNotas, type ColumnaLibro, type HojaLibro, type Valor } from './libro'
import { hojaIncidencias } from './obras'
import type { Lote } from './partes'

export const COLUMNAS_INVESTIGACION: ColumnaLibro[] = [
  { clave: 'titulo', encabezado: 'Título', ancho: 40, largo: true },
  { clave: 'autor', encabezado: 'Autor', ancho: 30 },
  { clave: 'fecha', encabezado: 'Año' },
  { clave: 'periodo', encabezado: 'Periodo' },
  { clave: 'tecnica', encabezado: 'Técnica', ancho: 26 },
  { clave: 'disciplina', encabezado: 'Disciplina' },
  { clave: 'acervo', encabezado: 'Acervo', ancho: 30 },
  { clave: 'ubicacion', encabezado: 'Ubicación', ancho: 24 },
  { clave: 'sigropam', encabezado: 'No. SIGROPAM' },
  { clave: 'enlace', encabezado: 'Enlace a la ficha', ancho: 46 },
]

export function filaInvestigacion(r: RegistroInvestigacion, sitio: string): Record<string, Valor> {
  return {
    titulo: r.titulo,
    autor: r.autor,
    // El mismo texto de la tabla: "ca. 1930", "S/F" o "Siglo XIX".
    fecha: r.fechaTexto,
    periodo: r.periodo,
    tecnica: r.tecnica,
    disciplina: r.disciplina,
    acervo: r.museoNombre || r.museo,
    ubicacion: r.ubicacion,
    // Vacío en una obra sin No. SIGROPAM; su enlace lleva el PE-XXXXX (INBAL-330).
    sigropam: r.sigropam,
    enlace: new URL(`/obras/${encodeURIComponent(r.clave)}`, sitio).toString(),
  }
}

export function hojasInvestigacion(
  lotes: Lote[],
  o: { miniaturas: boolean; notas: [string, Valor][] },
): HojaLibro[] {
  const obras = lotes.flatMap((l) => l.obras)
  const incidencias = lotes.flatMap((l) => l.incidencias ?? [])
  return [
    {
      nombre: 'Obras',
      columnas: COLUMNAS_INVESTIGACION,
      filas: obras,
      ...(o.miniaturas
        ? {
            miniaturas: {
              encabezado: 'Imagen',
              nota: 'Miniatura de la imagen principal, de referencia.',
              lista: lotes.flatMap((l) => l.miniaturas ?? l.obras.map(() => null)),
            },
          }
        : {}),
    },
    ...(incidencias.length ? [hojaIncidencias(incidencias)] : []),
    hojaNotas([
      ['Fuente', 'Colección Digital INBAL · Investigación, búsqueda avanzada'],
      ...o.notas,
      ['Obras en este archivo', obras.length],
      [
        'Uso',
        'Datos e imágenes de consulta pública. Las miniaturas son de referencia; consulta la licencia de cada obra en su ficha antes de reproducirla.',
      ],
    ]),
  ]
}
