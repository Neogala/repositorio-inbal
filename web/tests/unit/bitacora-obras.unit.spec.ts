import { describe, expect, it } from 'vitest'

import { eventoDeObra } from '@/hooks/bitacora-obras'

const propuesta = { cambios: { titulo: 'B' }, base: { titulo: 'A' } }

describe('eventoDeObra', () => {
  it('registra crear', () => {
    expect(eventoDeObra('create', { titulo: 'A' }, {})).toEqual({ tipo: 'nuevo', accion: 'creo' })
  })

  it('un cambio enviado queda pendiente con su antes y después', () => {
    const e = eventoDeObra('update', { revision: 'enviada', propuesta }, {})
    expect(e).toEqual({ tipo: 'pendiente', resumen: 'Título: A → B' })
  })

  it('la relación con el catálogo no sale en el resumen; su nombre va en el campo de texto', () => {
    const conCatalogo = {
      cambios: { autor: 'Kahlo, Frida', autorCat: 9 },
      base: { autor: 'Frida Kahlo', autorCat: null },
    }
    const e = eventoDeObra('update', { revision: 'enviada', propuesta: conCatalogo }, {})
    expect(e).toEqual({ tipo: 'pendiente', resumen: 'Autor: Frida Kahlo → Kahlo, Frida' })
    expect(eventoDeObra('update', { tecnica: 'Óleo', tecnicaCat: 4 }, { tecnica: 'oleo' })).toEqual({
      tipo: 'edicion',
      resumen: 'Técnica',
    })
  })

  it('otra edición sobre lo pendiente actualiza el mismo registro', () => {
    const nueva = { cambios: { titulo: 'C' }, base: { titulo: 'A' } }
    const e = eventoDeObra(
      'update',
      { revision: 'enviada', propuesta: nueva },
      { revision: 'enviada', propuesta },
    )
    expect(e).toEqual({ tipo: 'actualizar', resumen: 'Título: A → C' })
  })

  it('sin cambios en lo pendiente no registra nada', () => {
    const obra = { revision: 'enviada', propuesta }
    expect(eventoDeObra('update', obra, obra)).toBeNull()
  })

  it('cierra lo pendiente al decidir o si el editor lo retira', () => {
    const previo = { revision: 'enviada', propuesta }
    expect(eventoDeObra('update', { revision: 'aprobada' }, previo)).toEqual({
      tipo: 'decision',
      estado: 'aprobada',
    })
    expect(eventoDeObra('update', { revision: 'rechazada' }, previo)).toEqual({
      tipo: 'decision',
      estado: 'rechazada',
    })
    expect(eventoDeObra('update', { revision: null }, previo)).toEqual({
      tipo: 'decision',
      estado: 'retirada',
    })
  })

  it('distingue publicar y ocultar', () => {
    expect(eventoDeObra('update', { publicada: true }, { publicada: false })).toMatchObject({
      accion: 'publico',
    })
    expect(eventoDeObra('update', { publicada: false }, { publicada: true })).toMatchObject({
      accion: 'oculto',
    })
  })

  it('ocultar o publicar con cambios por aprobar se registra aparte (INBAL-322)', () => {
    const propuesta = { cambios: { titulo: 'B' }, base: { titulo: 'A' } }
    const previo = { publicada: true, revision: 'enviada', propuesta }
    expect(eventoDeObra('update', { ...previo, publicada: false }, previo)).toEqual({
      tipo: 'nuevo',
      accion: 'oculto',
    })
    expect(
      eventoDeObra('update', { ...previo, publicada: true }, { ...previo, publicada: false }),
    ).toEqual({ tipo: 'nuevo', accion: 'publico' })
  })

  it('nombra los campos editados e ignora los calculados', () => {
    const e = eventoDeObra(
      'update',
      { titulo: 'B', autor: 'X', busqueda: 'b', updatedAt: '2' },
      { titulo: 'A', autor: 'X', busqueda: 'a', updatedAt: '1' },
    )
    expect(e).toEqual({ tipo: 'edicion', resumen: 'Título' })
  })

  it('una relación poblada no cuenta como cambio', () => {
    expect(eventoDeObra('update', { imagen: { id: 5, url: 'x' } }, { imagen: 5 })).toBeNull()
  })
})
