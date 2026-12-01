// @vitest-environment node
// INBAL-319: con los 18 acervos definitivos, una obra que ya tenía un acervo que salió de
// la lista (p. ej. Cabañas, ICC) sigue pudiendo guardarse desde el panel, pero no se le
// puede asignar ese acervo a otra obra.
import { getPayload, type Payload, type PayloadRequest } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { acervoValido } from '@/collections/Obras'
import config from '@/payload.config'

let payload: Payload
const sufijo = String(Date.now()).slice(-6)
const obras: number[] = []
const rest = { payloadAPI: 'REST' } as Partial<PayloadRequest>

async function crearObra(n: number, museo: string) {
  // La API local (importadores) no valida la clave: así quedaron las obras de dev y producción.
  const obra = await payload.create({
    collection: 'obras',
    overrideAccess: true,
    data: {
      titulo: `Acervo retirado ${n}`,
      autor: 'Autor de prueba',
      fechaTexto: '1940',
      tecnica: 'Óleo sobre tela',
      disciplina: 'Pintura',
      museo,
      sigropam: `77${sufijo}${n}`,
      publicada: false,
      derechos: 'libre',
    },
  })
  obras.push(obra.id)
  return obra
}

describe('Acervos definitivos', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'obras',
      where: { id: { in: obras } },
      overrideAccess: true,
      trash: true,
    })
  })

  it('una obra con acervo retirado se guarda y conserva su acervo', async () => {
    const obra = await crearObra(1, 'ICC')
    const editada = await payload.update({
      collection: 'obras',
      id: obra.id,
      data: { titulo: 'Acervo retirado 1, editada' },
      overrideAccess: true,
      req: rest,
    })
    expect(editada).toMatchObject({ museo: 'ICC', titulo: 'Acervo retirado 1, editada' })
  })

  it('no se le asigna un acervo retirado a otra obra', async () => {
    const obra = await crearObra(2, 'MUNAL')
    const error = await payload
      .update({
        collection: 'obras',
        id: obra.id,
        data: { museo: 'ICC' },
        overrideAccess: true,
        req: rest,
      })
      .catch((e) => e)
    expect(error).toMatchObject({ name: 'ValidationError' })
  })

  it('acepta los acervos nuevos de la lista', async () => {
    const obra = await crearObra(3, 'MUNAL')
    const editada = await payload.update({
      collection: 'obras',
      id: obra.id,
      data: { museo: 'LAA' },
      overrideAccess: true,
      req: rest,
    })
    expect(editada.museo).toBe('LAA')
  })

  it('en el formulario del panel (sin valor previo) reconoce el acervo guardado', async () => {
    const obra = await crearObra(4, 'MCDR')
    const req = { ...rest, payload } as unknown as PayloadRequest
    const opciones = { req, required: true } as unknown as Parameters<typeof acervoValido>[1]
    expect(await acervoValido('MCDR', { ...opciones, id: obra.id })).toBe(true)
    expect(await acervoValido('MCDR', opciones)).toBe(
      'Ese acervo no existe en la colección Acervos.',
    )
    expect(await acervoValido('MCA', { ...opciones, id: obra.id })).toBe(
      'Ese acervo no existe en la colección Acervos.',
    )
  })
})
