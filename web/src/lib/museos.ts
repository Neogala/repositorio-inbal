// Clave que usan los nombres de imagen (<MUSEO>_<SIGROPAM>) y nombre para mostrar.
// Son los acervos de la colección Acervos; el importador del Excel los reconoce.
// INBAL-319: los 18 acervos definitivos, con los nombres y el orden que dio el INBAL.
// Las claves de los que ya existían no cambian (las usan obras, usuarios e imágenes).
export const MUSEOS = [
  { value: 'MAM', label: 'Museo de Arte Moderno' },
  { value: 'MUNAL', label: 'Museo Nacional de Arte' },
  { value: 'MACG', label: 'Museo de Arte Carrillo Gil' },
  { value: 'MTAC', label: 'Museo de Arte Contemporáneo Internacional Rufino Tamayo' },
  { value: 'MUNAE', label: 'Museo Nacional de la Estampa' },
  { value: 'MNSC', label: 'Museo Nacional de San Carlos' },
  { value: 'MPBA', label: 'Museo del Palacio de Bellas Artes' },
  { value: 'GPBA', label: 'Gerencia del Palacio de Bellas Artes' },
  { value: 'MMDR', label: 'Museo Mural Diego Rivera' },
  { value: 'MCEDRFK', label: 'Museo Casa Estudio Diego Rivera' },
  { value: 'CAPILLA', label: 'Capilla Alfonsina' },
  { value: 'EXTERESA', label: 'Ex Teresa Arte Actual' },
  { value: 'SAPS', label: 'Sala de Arte Público Siqueiros' },
  { value: 'LAA', label: 'Laboratorio Arte Alameda' },
  { value: 'ENPEG', label: 'Escuela Nacional de Pintura, Escultura y Grabado La Esmeralda' },
  { value: 'MACJ', label: 'Museo de Arte Historia de Ciudad Juárez' },
  { value: 'IAGO', label: 'Instituto de Artes Gráficas de Oaxaca' },
  {
    value: 'CENCROPAM',
    label: 'Centro Nacional de Conservación y Registro del Patrimonio Artístico Mueble',
  },
] as const

// Nombre completo de una clave, o la clave tal cual si no está en la lista.
export function nombreDeMuseo(clave: string): string {
  return MUSEOS.find((m) => m.value === clave)?.label ?? clave
}
