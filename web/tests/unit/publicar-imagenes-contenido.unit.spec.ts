import { describe, expect, it, vi } from 'vitest'
import {
  publicarImagenesContenido,
  publicarImagenesInicio,
} from '../../src/hooks/publicar-imagenes-contenido'

function contexto(restringida = false, privada = true) {
  return {
    payload: {
      findByID: vi.fn().mockResolvedValue({ privada, prefix: 'inbal-finales' }),
      find: vi.fn().mockResolvedValue({ docs: restringida ? [{ id: 5 }] : [] }),
      update: vi.fn(),
    },
  }
}
describe('publicación explícita de nuevas imágenes de contenido', () => {
  it('no publica contenido oculto ni toca el flujo de disco', async () => {
    const req = contexto()
    vi.stubEnv('S3_BUCKET', '')
    await publicarImagenesContenido({
      req,
      doc: { publicada: true },
      collection: { slug: 'acervos' },
    } as never)
    await publicarImagenesInicio({ req, doc: {} } as never)
    vi.stubEnv('S3_BUCKET', 'prueba')
    await publicarImagenesContenido({
      req,
      doc: { publicada: false },
      collection: { slug: 'acervos' },
    } as never)
    expect(req.payload.findByID).not.toHaveBeenCalled()
  })
  it('publica al asociar a un acervo público, deduplicando las referencias', async () => {
    vi.stubEnv('S3_BUCKET', 'prueba')
    const req = contexto()
    await publicarImagenesContenido({
      req,
      collection: { slug: 'acervos' },
      doc: { publicada: true, imagen: 1, curaduria: { imagen: { id: 1 }, extras: [2, null] } },
    } as never)
    expect(req.payload.update).toHaveBeenCalledTimes(2)
  })
  it('no hace pública una imagen que está en una obra oculta o restringida', async () => {
    vi.stubEnv('S3_BUCKET', 'prueba')
    const req = contexto(true)
    await publicarImagenesContenido({
      req,
      collection: { slug: 'curadurias' },
      doc: { publicada: true, portada: 1 },
    } as never)
    expect(req.payload.update).not.toHaveBeenCalled()
  })
  it('recorre los campos de Inicio y no vuelve a publicar una imagen ya pública', async () => {
    vi.stubEnv('S3_BUCKET', 'prueba')
    const req = contexto()
    await publicarImagenesInicio({
      req,
      doc: { portadaObras: [1, { id: 2 }], tarjetas: [{ imagen: 3, texto: 'Texto' }], otro: null },
    } as never)
    expect(req.payload.update).toHaveBeenCalledTimes(3)
    const publica = contexto(false, false)
    await publicarImagenesInicio({ req: publica, doc: { portadaInicial: 1 } } as never)
    expect(publica.payload.update).not.toHaveBeenCalled()
  })
})
