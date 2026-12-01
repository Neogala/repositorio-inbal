import { describe, expect, it } from 'vitest'

import { revisarInicio } from '@/lib/revisar-inicio'

const completa = {
  portadaObras: Array(8).fill(1),
  portadaInicial: 1,
  accesos: [{ titulo: 'Obras', enlace: '/obras', descripcion: 'Todas', imagen: 1 }],
  curaduriaInaugural: 1,
  destacadas: [{ obra: 1 }],
  acervosGaleria: [1],
  recursos: [{ titulo: 'Guía', enlace: '/guia' }],
  cifras: [{ valor: 1, texto: 'obras' }],
}

describe('revisarInicio', () => {
  it('sin avisos cuando está completa', () => {
    expect(revisarInicio(completa)).toEqual([])
  })

  it('una página vacía avisa en todas las pestañas', () => {
    const pestanas = new Set(revisarInicio({}).map((a) => a.pestana))
    expect([...pestanas]).toEqual(['Portada', 'Accesos', 'Curaduría y destacadas', 'Acervos y recursos'])
  })

  it('dice cuántas obras faltan en la portada', () => {
    const [aviso] = revisarInicio({ ...completa, portadaObras: Array(5).fill(1) })
    expect(aviso.texto).toBe('Faltan 3 obras para el mínimo de 8.')
  })

  it('nombra la tarjeta y el recurso incompletos', () => {
    const textos = revisarInicio({
      ...completa,
      accesos: [{ titulo: 'Fondos', enlace: '', descripcion: 'x', imagen: 1 }],
      recursos: [{ titulo: 'Guía' }],
    }).map((a) => a.texto)
    expect(textos).toEqual([
      '"Fondos" no tiene enlace: saldrá como Próximamente.',
      'El recurso "Guía" no tiene enlace.',
    ])
  })

  it('avisa las tarjetas sin imagen o con imagen privada: salen solo con su color', () => {
    const textos = revisarInicio(
      { ...completa, accesos: [...completa.accesos, { titulo: 'Fondos', enlace: '/fondos', descripcion: 'x' }] },
      { imagenes: 0, obras: 0, accesos: 2 },
    ).map((a) => a.texto)
    expect(textos).toEqual([
      '"Fondos" no tiene imagen: saldrá solo con su color.',
      '2 tarjetas tienen una imagen privada y saldrán solo con su color. Elige una imagen de una obra con derechos validados.',
    ])
  })

  it('avisa lo que no se verá, en singular y plural', () => {
    const textos = revisarInicio(completa, { imagenes: 2, obras: 1 }).map((a) => a.texto)
    expect(textos).toEqual([
      '2 imágenes son privadas y no se verán en el sitio.',
      '1 obra destacada está oculta y no se verá en el sitio.',
    ])
  })
})
