import { describe, expect, it } from 'vitest'

import { resumenPermisos } from '@/hooks/bitacora-permisos'
import { camposCambiados, revisarPermisosObra } from '@/hooks/permisos-obra'

const superadmin = { id: 1, rol: 'admin' }
const contenidos = { id: 2, rol: 'contenidos' }
const responsable = { id: 3, rol: 'responsable', acervo: 'MAM' }
const editor = { id: 7, rol: 'editor', acervo: 'MAM' }
const validador = { ...editor, id: 8, validaDerechos: true }

type Obra = Record<string, unknown>
const oculta: Obra = { id: 50, titulo: 'A', museo: 'MAM', publicada: false, derechos: 'libre' }

// Como el hook: `data` llega completo (Payload lo llena con lo guardado) y `enviados` son las
// llaves que mandó la persona.
function guardar(user: object, cambios: Obra, original: Obra = oculta) {
  const data = { ...original, ...cambios }
  const error = revisarPermisosObra(user, data, original, Object.keys(cambios))
  return { error, data }
}

describe('camposCambiados', () => {
  it('solo cuenta lo que se mandó y es distinto; publicada y lo calculado no', () => {
    const data = { ...oculta, titulo: 'B', publicada: true, busqueda: 'x' }
    expect(camposCambiados(data, oculta, ['titulo', 'publicada', 'busqueda'])).toEqual(['titulo'])
    expect(camposCambiados({ ...oculta }, oculta, ['titulo'])).toEqual([])
  })

  it('una relación poblada y su id son el mismo valor', () => {
    const original = { ...oculta, imagen: 5 }
    expect(camposCambiados({ ...original, imagen: { id: 5 } }, original, ['imagen'])).toEqual([])
  })

  it('volver a mandar lo ya propuesto no es un cambio nuevo', () => {
    const original = {
      ...oculta,
      publicada: true,
      propuesta: { cambios: { titulo: 'B' }, base: { titulo: 'A' } },
    }
    expect(camposCambiados({ ...original, titulo: 'B' }, original, ['titulo'])).toEqual([])
  })
})

describe('editor de acervo', () => {
  it('edita la ficha de su acervo y queda como autor', () => {
    const { error, data } = guardar(editor, { titulo: 'B' })
    expect(error).toBeNull()
    expect(data.revisionAutores).toEqual([{ id: 7, como: ['edito'] }])
  })

  it('crear la ficha cuenta como participación aparte de modificarla (INBAL-322)', () => {
    const { error, data } = guardar(editor, { titulo: 'A', museo: 'MAM' }, {})
    expect(error).toBeNull()
    expect(data.revisionAutores).toEqual([{ id: 7, como: ['creo'] }])
    // Si otra persona la modifica, cada quien conserva lo que hizo.
    const creada = { ...oculta, revisionAutores: data.revisionAutores }
    expect(guardar(responsable, { titulo: 'B' }, creada).data.revisionAutores).toEqual([
      { id: 7, como: ['creo'] },
      { id: 3, como: ['edito'] },
    ])
  })

  it('no pasa la obra a otro acervo', () => {
    expect(guardar(editor, { museo: 'MUNAL' }).error).toMatchObject({ path: 'museo' })
  })

  it('no publica ni oculta', () => {
    expect(guardar(editor, { publicada: true }).error).toMatchObject({ path: 'publicada' })
    const publicada = { ...oculta, publicada: true }
    expect(guardar(editor, { publicada: false }, publicada).error).toMatchObject({
      path: 'publicada',
    })
  })

  it('no confirma derechos sin el permiso, pero sí puede restringirlos', () => {
    const pendiente = { ...oculta, derechos: 'por-confirmar' }
    for (const derechos of ['libre', 'autorizada']) {
      expect(guardar(editor, { derechos }, pendiente).error).toMatchObject({ path: 'derechos' })
    }
    expect(guardar(editor, { derechos: 'restringida' }, pendiente).error).toBeNull()
    // Guardar el formulario con los derechos que ya tenía no es confirmarlos.
    expect(guardar(editor, { derechos: 'libre', titulo: 'B' }).error).toBeNull()
  })

  it('con el permiso de validación sí confirma derechos', () => {
    const pendiente = { ...oculta, derechos: 'por-confirmar' }
    expect(guardar(validador, { derechos: 'libre' }, pendiente).error).toBeNull()
  })

  it('si edita una ficha ya aprobada, vuelve a revisión', () => {
    const aprobada = { ...oculta, revision: 'aprobada' }
    const { error, data } = guardar(editor, { titulo: 'B' }, aprobada)
    expect(error).toBeNull()
    expect(data.revision).toBe('enviada')
    expect(data.revisionAutores).toEqual([{ id: 7, como: ['edito'] }])
    // Sin cambios reales, sigue aprobada.
    expect(guardar(editor, { titulo: 'A' }, aprobada).data.revision).toBe('aprobada')
  })
  it('confirmar derechos de una ficha aprobada no la regresa a revisión', () => {
    const aprobada = { ...oculta, revision: 'aprobada', derechos: 'por-confirmar', imagen: 9 }
    const { error, data } = guardar(validador, { derechos: 'autorizada' }, aprobada)
    expect(error).toBeNull()
    expect(data.revision).toBe('aprobada')
    expect(data.revisionAutores).toBeUndefined()
    // Si además cambia la ficha, eso sí vuelve a revisión.
    expect(
      guardar(validador, { derechos: 'autorizada', titulo: 'B' }, aprobada).data.revision,
    ).toBe('enviada')
  })
})

describe('administrador de contenidos', () => {
  const aprobada = { ...oculta, revision: 'aprobada' }

  it('publica obras aprobadas y oculta publicadas', () => {
    expect(guardar(contenidos, { publicada: true }, aprobada).error).toBeNull()
    expect(
      guardar(contenidos, { publicada: false }, { ...oculta, publicada: true }).error,
    ).toBeNull()
  })

  it('no publica lo que no aprobó su acervo', () => {
    for (const revision of [null, 'enviada', 'rechazada']) {
      expect(guardar(contenidos, { publicada: true }, { ...oculta, revision }).error).toMatchObject(
        { path: 'publicada' },
      )
    }
  })

  it('no edita la ficha', () => {
    expect(guardar(contenidos, { titulo: 'B' }, aprobada).error).toMatchObject({ path: 'titulo' })
  })

  it('con el permiso de validación sí confirma derechos', () => {
    const pendiente = { ...aprobada, derechos: 'por-confirmar' }
    expect(guardar(contenidos, { derechos: 'libre' }, pendiente).error).toMatchObject({
      path: 'derechos',
      message: 'Solo una persona con validación de derechos puede confirmarlos.',
    })
    const validada = guardar(
      { ...contenidos, validaDerechos: true },
      { derechos: 'libre' },
      pendiente,
    )
    expect(validada.error).toBeNull()
    // Sigue aprobada: después de validar derechos, contenidos la publica.
    expect(validada.data.revision).toBe('aprobada')
  })

  it('derechos por confirmar no dan permiso de publicar la imagen', () => {
    const conImagen = { ...aprobada, derechos: 'por-confirmar', imagen: 9 }
    expect(guardar(contenidos, { publicada: true }, conImagen).error).toMatchObject({
      path: 'derechos',
    })
    // Restringida se publica sin imagen.
    expect(
      guardar(contenidos, { publicada: true }, { ...conImagen, derechos: 'restringida' }).error,
    ).toBeNull()
  })

  // INBAL-314: una ficha sin imagen tampoco se publica con los derechos pendientes; antes
  // pasaba y salía en la búsqueda pública.
  it('sin imagen tampoco se publica con derechos por confirmar o vacíos', () => {
    const sinImagen = { ...aprobada, imagen: null }
    for (const derechos of ['por-confirmar', null]) {
      expect(
        guardar(contenidos, { publicada: true }, { ...sinImagen, derechos }).error,
      ).toMatchObject({ path: 'derechos', message: expect.stringContaining('por confirmar') })
    }
    expect(
      guardar(superadmin, { publicada: true }, { ...sinImagen, derechos: 'por-confirmar' }).error,
    ).toMatchObject({ path: 'derechos' })
    for (const derechos of ['libre', 'autorizada', 'restringida'])
      expect(guardar(contenidos, { publicada: true }, { ...sinImagen, derechos }).error).toBeNull()
  })

  it('una obra ya publicada con derechos por confirmar se puede ocultar y seguir editando', () => {
    const publicada = { ...aprobada, publicada: true, derechos: 'por-confirmar' }
    expect(guardar(contenidos, { publicada: false }, publicada).error).toBeNull()
    expect(guardar(contenidos, {}, publicada).error).toBeNull()
  })
})

describe('responsable de acervo', () => {
  it('edita su acervo pero no publica', () => {
    expect(guardar(responsable, { titulo: 'B' }).error).toBeNull()
    expect(
      guardar(responsable, { publicada: true }, { ...oculta, revision: 'aprobada' }).error,
    ).toMatchObject({ path: 'publicada' })
  })
})

describe('superadministrador', () => {
  it('interviene: publica sin aprobación, pero no con derechos pendientes', () => {
    expect(guardar(superadmin, { publicada: true }).error).toBeNull()
    const conImagen = { ...oculta, derechos: 'por-confirmar', imagen: 9 }
    expect(guardar(superadmin, { publicada: true }, conImagen).error).toMatchObject({
      path: 'derechos',
    })
  })

  it('ocultar una obra con cambios pendientes no lo vuelve autor (INBAL-322)', () => {
    const pendiente = {
      ...oculta,
      publicada: true,
      revision: 'enviada',
      propuesta: { cambios: { titulo: 'B' }, base: { titulo: 'A' } },
      revisionAutores: [{ id: 7, como: ['edito'] }],
    }
    for (const u of [superadmin, contenidos]) {
      const { error, data } = guardar(u, { titulo: 'A', publicada: false }, pendiente)
      expect(error).toBeNull()
      expect(data.revisionAutores).toEqual([{ id: 7, como: ['edito'] }])
    }
  })

  it('edita una obra publicada directo, sin dejarse como autor pendiente', () => {
    const publicada = { ...oculta, publicada: true }
    const { error, data } = guardar(superadmin, { titulo: 'B' }, publicada)
    expect(error).toBeNull()
    expect(data.revisionAutores).toBeUndefined()
  })
})

describe('resumenPermisos', () => {
  it('describe el alta', () => {
    expect(resumenPermisos({ rol: 'editor', acervo: 'MAM', validaDerechos: false }, null)).toBe(
      'Alta con rol Editor de acervo\nAcervo: MAM\nValida derechos: No\nExporta a Excel: No',
    )
  })

  it('describe solo lo que cambió', () => {
    const antes = { rol: 'editor', acervo: 'MAM', validaDerechos: false, activo: true }
    expect(resumenPermisos({ ...antes, rol: 'responsable', acervo: '*' }, antes)).toBe(
      'Rol: Editor de acervo → Responsable de acervo\nAcervo: MAM → Todos los acervos',
    )
    expect(resumenPermisos({ ...antes, validaDerechos: true, activo: false }, antes)).toBe(
      'Valida derechos: No → Sí\nCuenta: Activa → Desactivada',
    )
    expect(resumenPermisos({ ...antes, exportaExcel: true }, antes)).toBe(
      'Exporta a Excel: No → Sí',
    )
    expect(resumenPermisos({ ...antes, nombre: 'Otro' } as never, antes)).toBe('')
  })
})
