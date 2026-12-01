import { describe, expect, it } from 'vitest'

import { motivoSinPublicar } from '@/lib/motivo-publicar'

// INBAL-315: la casilla "Publicada en el sitio" se deshabilita y explica por qué, con las
// mismas reglas que valida el servidor.
const contenidos = { id: 2, rol: 'contenidos' }
const superadmin = { id: 1, rol: 'admin' }
const editor = { id: 7, rol: 'editor', acervo: 'MAM' }
const lista = { publicada: false, revision: 'aprobada', derechos: 'autorizada' }

describe('motivoSinPublicar', () => {
  it('quien no gestiona contenidos no publica', () => {
    expect(motivoSinPublicar(editor, lista)).toMatch(/administrador de contenidos/)
  })

  it('contenidos publica una ficha aprobada con derechos validados', () => {
    expect(motivoSinPublicar(contenidos, lista)).toBeNull()
  })

  it('sin aprobación del responsable no se publica', () => {
    expect(motivoSinPublicar(contenidos, { ...lista, revision: 'enviada' })).toMatch(/aprueba/)
  })

  it('con derechos por confirmar no se publica, ni el superadministrador', () => {
    for (const user of [contenidos, superadmin])
      expect(motivoSinPublicar(user, { ...lista, derechos: 'por-confirmar' })).toMatch(
        /por confirmar/,
      )
  })

  it('una obra ya publicada siempre se puede ocultar', () => {
    expect(
      motivoSinPublicar(contenidos, { publicada: true, revision: null, derechos: 'por-confirmar' }),
    ).toBeNull()
  })
})
