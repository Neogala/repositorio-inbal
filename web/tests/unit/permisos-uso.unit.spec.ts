import { describe, expect, it } from 'vitest'

import { USOS_PERMITIDOS, campoPermisosUso } from '@/lib/permisos-uso'

// INBAL-256: los permisos de uso de un archivo son internos y solo los cambia quien
// valida derechos.
type Acceso = (args: { req: { user?: unknown } }) => boolean

const campo = campoPermisosUso() as unknown as {
  name: string
  access: { read: Acceso; create: Acceso; update: Acceso }
  fields: unknown[]
}
const con = (user: unknown) => ({ req: { user } })

describe('permisos de uso de un archivo', () => {
  it('es un grupo "permisos" que empieza por confirmar', () => {
    expect(campo.name).toBe('permisos')
    expect(USOS_PERMITIDOS[0].value).toBe('por-confirmar')
  })

  it('el público no lo lee; cualquiera del panel sí', () => {
    expect(campo.access.read(con(undefined))).toBe(false)
    expect(campo.access.read(con({ rol: 'editor' }))).toBe(true)
  })

  it('solo lo cambian el superadministrador y quien valida derechos', () => {
    for (const acceso of [campo.access.create, campo.access.update]) {
      expect(acceso(con({ rol: 'admin' }))).toBe(true)
      expect(acceso(con({ rol: 'responsable', validaDerechos: true }))).toBe(true)
      expect(acceso(con({ rol: 'editor' }))).toBe(false)
      expect(acceso(con({ rol: 'contenidos' }))).toBe(false)
      expect(acceso(con(undefined))).toBe(false)
    }
  })
})
