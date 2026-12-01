import { S3Client } from '@aws-sdk/client-s3'
import { Readable } from 'node:stream'
import { describe, expect, it, vi } from 'vitest'
import { almacenImagen, borrarDefinitivos, firmarTemporal } from '../../src/lib/almacen-imagen'
import { subidasImagen } from '../../src/lib/esquema-subidas-imagen'
import { getTableConfig } from '@payloadcms/db-postgres/drizzle/pg-core'

describe('almacén privado de imágenes', () => {
  it('firma solo el temporal, vinculando tipo y longitud con dos minutos de vida', async () => {
    vi.stubEnv('S3_BUCKET', 'imagenes')
    vi.stubEnv('S3_ENDPOINT', 'https://storage.test')
    vi.stubEnv('S3_REGION', 'us-east-1')
    vi.stubEnv('S3_ACCESS_KEY_ID', 'prueba')
    vi.stubEnv('S3_SECRET_ACCESS_KEY', 'prueba')
    const url = new URL(await firmarTemporal('id', 'obra.png', 'image/png', 6000000))
    expect(url.pathname).toBe('/imagenes/inbal-temporales/id/obra.png')
    expect(url.searchParams.get('X-Amz-Expires')).toBe('120')
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toContain('content-length')
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toContain('content-type')
  })
  it('lee un flujo, guarda sin ACL pública y elimina solo el prefijo definitivo del trabajo', async () => {
    const send = vi.spyOn(S3Client.prototype, 'send')
    send.mockResolvedValueOnce({ Body: Readable.from([Buffer.from('abc')]) } as never)
    const partes = []
    for await (const parte of await almacenImagen.leer('temporal')) partes.push(parte)
    expect(Buffer.concat(partes).toString()).toBe('abc')
    send.mockResolvedValueOnce({} as never)
    await expect(almacenImagen.leer('inexistente')).rejects.toThrow('No se encontró')
    send.mockResolvedValueOnce({} as never)
    await almacenImagen.guardar('definitivo/obra.png', Buffer.from('abc'), 'image/png')
    expect((send.mock.calls.at(-1)![0] as { input: unknown }).input).toMatchObject({
      CacheControl: 'private, no-store',
    })
    send
      .mockResolvedValueOnce({ Contents: [{ Key: 'inbal-finales/id/a.png' }, {}] } as never)
      .mockResolvedValueOnce({} as never)
    await borrarDefinitivos('id')
    expect((send.mock.calls.at(-2)![0] as { input: unknown }).input).toMatchObject({
      Prefix: 'inbal-finales/id/',
    })
    send.mockResolvedValueOnce({} as never)
    await borrarDefinitivos('vacio')
  })
  it('registra el índice que limita el procesamiento entre instancias', () => {
    const config = getTableConfig(subidasImagen)
    expect(config.indexes.map((i) => i.config.name)).toContain('subidas_imagen_un_proceso')
    expect(config.name).toBe('subidas_imagen')
  })
})
