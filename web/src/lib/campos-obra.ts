// Nombres en el panel de los campos que se ven en revisión y en la bitácora.
export const ETIQUETAS_OBRA: Record<string, string> = {
  publicada: 'Publicada',
  titulo: 'Título',
  autor: 'Autor',
  autorVida: 'Vida del autor',
  descripcion: 'Descripción pública',
  fechaTexto: 'Fecha',
  anioInicio: 'Año inicial',
  anioFin: 'Año final',
  tecnica: 'Técnica',
  tipo: 'Tipo',
  museo: 'Acervo',
  imagen: 'Imagen',
  galeria: 'Galería',
  derechos: 'Derechos',
  periodo: 'Periodo',
  disciplina: 'Disciplina',
  dimensiones: 'Dimensiones',
  fondo: 'Fondo o colección',
  localizacion: 'Localización',
  observaciones: 'Observaciones',
  fechaAproximada: 'Fecha aproximada',
  altoCm: 'Alto (cm)',
  anchoCm: 'Ancho (cm)',
  profundidadCm: 'Fondo (cm)',
  autorMuerte: 'Año de muerte del autor',
  sigropam: 'No. SIGROPAM',
  pagoEspecie: 'No. de Pago en Especie',
  sinSigropam: 'No se cuenta con No. SIGROPAM',
}

export const etiquetaObra = (campo: string) => ETIQUETAS_OBRA[campo] ?? campo

// La relación con el catálogo (autorCat, tecnicaCat…) no se muestra: su nombre ya va en el
// campo de texto del mismo nombre, que cambia junto con ella.
export const campoVisible = (campo: string) => !campo.endsWith('Cat')

export const mostrarValor = (valor: unknown) => {
  if (valor === null || valor === undefined || valor === '') return '(vacío)'
  return typeof valor === 'object' ? 'modificado' : String(valor)
}
