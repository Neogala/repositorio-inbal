// Catálogos de INBAL-284: qué colección alimenta cada campo de la obra.
// `campoObra` es el campo de texto de Obras que guarda la copia del nombre; la relación
// es `<campoObra>Cat`.
export const CATALOGOS = {
  autores: { singular: 'Autor', plural: 'Autores', prefijo: 'AUT', campoObra: 'autor', hoja: 'AUTOR' },
  tecnicas: { singular: 'Técnica', plural: 'Técnicas', prefijo: 'TEC', campoObra: 'tecnica', hoja: 'TECNICA' },
  disciplinas: {
    singular: 'Disciplina',
    plural: 'Disciplinas',
    prefijo: 'DIS',
    campoObra: 'disciplina',
    hoja: 'DISCIPLINA',
  },
  periodos: { singular: 'Periodo', plural: 'Periodos', prefijo: 'PER', campoObra: 'periodo', hoja: 'PERIODO' },
} as const

export type CatalogoSlug = keyof typeof CATALOGOS
export const SLUGS_CATALOGO = Object.keys(CATALOGOS) as CatalogoSlug[]
