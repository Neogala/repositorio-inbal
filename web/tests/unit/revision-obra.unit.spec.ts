import { describe, expect, it } from 'vitest'

import {
  aplicarPropuesta,
  autoresDeRevision,
  decidirRevision,
  describirParticipante,
  motivoBloqueo,
  participacionDe,
  participantesDeRevision,
  sumarAutor,
  separarPropuesta,
} from '@/endpoints/revision-obra'

describe('separarPropuesta', () => {
  const original = { titulo: 'A', tecnica: null, medidas: { alto: 1 }, busqueda: 'a' }

  it('guardar el formulario sin tocar nada no propone nada', () => {
    const data = { titulo: 'A', tecnica: undefined, medidas: { alto: 1 } }
    expect(separarPropuesta(data, original)).toBeNull()
  })

  it('aparta el cambio y deja lo publicado en los datos', () => {
    const data: Record<string, unknown> = { titulo: 'B', medidas: { alto: 1 } }
    expect(separarPropuesta(data, original)).toEqual({
      cambios: { titulo: 'B' },
      base: { titulo: 'A' },
    })
    expect(data.titulo).toBe('A')
  })

  it('ignora lo que se calcula solo', () => {
    expect(separarPropuesta({ busqueda: 'b', editadoPor: 3 }, original)).toBeNull()
  })

  it('suma a la propuesta anterior y conserva el valor publicado', () => {
    const conPropuesta = {
      ...original,
      titulo: 'B',
      propuesta: { cambios: { titulo: 'B' }, base: { titulo: 'A' } },
    }
    const r = separarPropuesta({ titulo: 'C', tecnica: 'Óleo' }, conPropuesta)
    expect(r).toEqual({
      cambios: { titulo: 'C', tecnica: 'Óleo' },
      base: { titulo: 'A', tecnica: null },
    })
  })

  it('un guardado parcial conserva lo propuesto en los campos que no mandó', () => {
    const conPropuesta = {
      ...original,
      propuesta: { cambios: { titulo: 'B' }, base: { titulo: 'A' } },
    }
    // Payload completa data con lo guardado, aunque el editor solo mandó la técnica.
    const data = { titulo: 'A', tecnica: 'Óleo' }
    expect(separarPropuesta(data, conPropuesta, ['tecnica'])).toEqual({
      cambios: { titulo: 'B', tecnica: 'Óleo' },
      base: { titulo: 'A', tecnica: null },
    })
    expect(separarPropuesta({ titulo: 'A', tecnica: null }, conPropuesta, ['tecnica'])).toEqual(
      conPropuesta.propuesta,
    )
  })

  it('volver a lo publicado retira la propuesta', () => {
    const conPropuesta = {
      ...original,
      titulo: 'B',
      propuesta: { cambios: { titulo: 'B' }, base: { titulo: 'A' } },
    }
    expect(separarPropuesta({ titulo: 'A' }, conPropuesta)).toBeNull()
  })
})

describe('aplicarPropuesta', () => {
  const propuesta = { cambios: { titulo: 'B', imagen: 9 }, base: { titulo: 'A', imagen: 5 } }

  it('en el formulario usa la imagen propuesta', () => {
    expect(aplicarPropuesta({ titulo: 'A', imagen: 5 }, propuesta)).toEqual(propuesta.cambios)
  })

  it('con la imagen poblada deja la publicada para no perder la miniatura', () => {
    expect(aplicarPropuesta({ titulo: 'A', imagen: { id: 5 } }, propuesta)).toEqual({ titulo: 'B' })
  })
})

describe('decidirRevision', () => {
  const editor = { id: 7, revisa: false }
  const responsable = { id: 3, revisa: true }

  it('quien prepara la obra la envía a revisión y queda como autor', () => {
    expect(decidirRevision('enviar', { publicada: false }, editor, '')).toEqual({
      datos: {
        revision: 'enviada',
        revisionMotivo: null,
        revisionAutores: [{ id: 7, como: ['envio'] }],
      },
    })
  })

  it('una obra devuelta se puede volver a enviar y borra las observaciones anteriores', () => {
    const r = decidirRevision(
      'enviar',
      { revision: 'rechazada', revisionAutores: [{ id: 7, como: ['creo'] }] },
      editor,
      '',
    )
    expect(r).toEqual({
      datos: {
        revision: 'enviada',
        revisionMotivo: null,
        revisionAutores: [{ id: 7, como: ['creo', 'envio'] }],
      },
    })
  })

  it('no envía una obra publicada, una en revisión ni una ya aprobada', () => {
    expect(decidirRevision('enviar', { publicada: true }, editor, '')).toMatchObject({
      status: 409,
    })
    for (const revision of ['enviada', 'aprobada'] as const) {
      expect(decidirRevision('enviar', { revision }, editor, '')).toMatchObject({ status: 409 })
    }
  })

  it('el editor no aprueba ni devuelve', () => {
    const obra = { revision: 'enviada' as const }
    expect(decidirRevision('aprobar', obra, editor, '')).toMatchObject({ status: 403 })
    expect(decidirRevision('rechazar', obra, editor, 'no')).toMatchObject({ status: 403 })
  })

  it('aprobar no publica: deja la ficha lista para contenidos', () => {
    const obra = { revision: 'enviada' as const, revisionAutores: [7], editadoPor: 7 }
    expect(decidirRevision('aprobar', obra, responsable, '')).toEqual({
      datos: { revision: 'aprobada', revisionMotivo: null, propuesta: null, revisionAutores: [] },
    })
  })

  it('nadie aprueba ni devuelve sus propios cambios', () => {
    const suya = { revision: 'enviada' as const, revisionAutores: [3] }
    expect(decidirRevision('aprobar', suya, responsable, '')).toMatchObject({ status: 403 })
    expect(decidirRevision('rechazar', suya, responsable, 'x')).toMatchObject({ status: 403 })
    // Aunque no esté en la lista, el último que la guardó también es autor.
    const guardada = { revision: 'enviada' as const, editadoPor: { id: 3 } }
    expect(decidirRevision('aprobar', guardada, responsable, '')).toMatchObject({ status: 403 })
    // Ni el superadministrador.
    const delSuper = { revision: 'enviada' as const, revisionAutores: ['1'] }
    expect(decidirRevision('aprobar', delSuper, { id: 1, revisa: true }, '')).toMatchObject({
      status: 403,
    })
  })

  it('quien solo publicó u ocultó sí decide sobre la propuesta ajena (INBAL-322)', () => {
    // El superadministrador ocultó: quedó como último en guardar, pero la propuesta es del editor.
    const oculta = {
      publicada: false,
      revision: 'enviada' as const,
      revisionAutores: [{ id: 7, como: ['edito'] }],
      editadoPor: 1,
    }
    expect(decidirRevision('aprobar', oculta, { id: 1, revisa: true }, '')).toMatchObject({
      datos: { revision: 'aprobada' },
    })
    expect(decidirRevision('aprobar', oculta, { id: 7, revisa: true }, '')).toMatchObject({
      status: 403,
    })
  })

  it('el bloqueo explica qué hizo esa persona', () => {
    const creada = {
      revision: 'enviada' as const,
      revisionAutores: [
        { id: 3, como: ['creo'] },
        { id: 7, como: ['edito', 'envio'] },
      ],
    }
    const r = decidirRevision('aprobar', creada, responsable, '')
    expect(r).toMatchObject({ status: 403 })
    expect('error' in r && r.error).toMatch(/^Tú creaste esta ficha\. Mientras la ficha no se apruebe/)
  })

  it('devolver pide observaciones y no publica', () => {
    const obra = { revision: 'enviada' as const, revisionAutores: [7] }
    expect(decidirRevision('rechazar', obra, responsable, '')).toMatchObject({ status: 400 })
    expect(decidirRevision('rechazar', obra, responsable, 'Falta la técnica')).toEqual({
      datos: { revision: 'rechazada', revisionMotivo: 'Falta la técnica', propuesta: null },
    })
    // En una obra publicada se descarta lo propuesto y con ello sus autores.
    expect(
      decidirRevision('rechazar', { ...obra, publicada: true }, responsable, 'No'),
    ).toMatchObject({ datos: { revisionAutores: [] } })
  })

  it('no decide sobre una obra que no está en revisión', () => {
    expect(decidirRevision('aprobar', {}, responsable, '')).toMatchObject({ status: 409 })
    expect(decidirRevision('rechazar', { revision: 'aprobada' }, responsable, 'x')).toMatchObject({
      status: 409,
    })
  })
})

describe('autoresDeRevision', () => {
  it('junta la lista sin repetir y acepta los ids de antes de INBAL-322', () => {
    expect(autoresDeRevision({ revisionAutores: [7, '3'], editadoPor: { id: 7 } })).toEqual([7, 3])
    expect(
      autoresDeRevision({ revisionAutores: [{ id: 7, como: ['edito'] }, 7, null, { x: 1 }] }),
    ).toEqual([7])
    expect(autoresDeRevision({})).toEqual([])
  })

  it('el último que guardó solo cuenta si no hay lista (fichas anteriores a la lista)', () => {
    expect(autoresDeRevision({ editadoPor: { id: 3 } })).toEqual([3])
    expect(autoresDeRevision({ revisionAutores: [7], editadoPor: 1 })).toEqual([7])
  })

  it('conserva qué hizo cada quien y descarta valores desconocidos', () => {
    expect(
      participantesDeRevision({
        revisionAutores: [{ id: '7', como: ['envio', 'otro', 'creo'] }, { id: 7, como: ['edito'] }],
      }),
    ).toEqual([{ id: 7, como: ['creo', 'edito', 'envio'] }])
    expect(participacionDe({ revisionAutores: [7] }, 7)).toEqual([])
    expect(participacionDe({ revisionAutores: [7] }, 3)).toBeNull()
  })
})

describe('sumarAutor', () => {
  it('agrega a la persona o suma lo que hizo, sin repetir', () => {
    expect(sumarAutor({}, 7, 'creo')).toEqual([{ id: 7, como: ['creo'] }])
    const lista = [{ id: 7, como: ['envio'] }]
    expect(sumarAutor({ revisionAutores: lista }, 7, 'creo')).toEqual([
      { id: 7, como: ['creo', 'envio'] },
    ])
    expect(sumarAutor({ revisionAutores: lista }, 7, 'envio')).toEqual(lista)
    // No hereda como autor a quien guardó al último.
    expect(sumarAutor({ editadoPor: 1 }, 7, 'edito')).toEqual([{ id: 7, como: ['edito'] }])
  })
})

describe('motivoBloqueo y describirParticipante', () => {
  it('nombra lo que hizo cada quien', () => {
    expect(motivoBloqueo(['edito'], true)).toMatch(/^Tú propusiste estos cambios\. Por eso/)
    expect(motivoBloqueo(['edito'], false)).toMatch(/^Tú modificaste esta ficha\./)
    expect(motivoBloqueo(['envio'], false)).toMatch(/^Tú enviaste esta ficha a revisión\./)
    expect(motivoBloqueo(['creo', 'edito', 'envio'], false)).toMatch(
      /^Tú creaste esta ficha, la modificaste y la enviaste a revisión\. Mientras/,
    )
    expect(motivoBloqueo([], false)).toMatch(/^Tú preparaste estos cambios\./)
    expect(motivoBloqueo(['edito'], true)).toContain('otra persona responsable del acervo')
  })

  it('en tercera persona para el encabezado', () => {
    expect(describirParticipante(['creo'], false)).toBe('creó la ficha')
    expect(describirParticipante(['edito', 'envio'], false)).toBe('la modificó y la envió a revisión')
    expect(describirParticipante(['edito'], true)).toBe('propuso cambios')
    expect(describirParticipante([], true)).toBe('')
  })
})
