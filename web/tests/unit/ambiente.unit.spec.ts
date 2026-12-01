import { describe, expect, it } from 'vitest'

import {
  ambienteActual,
  claveAmbiente,
  destinoEnlace,
  dominio,
  rutaContenido,
  rutaVistaPreviaObra,
} from '@/lib/ambiente'

// INBAL-320: cada ambiente (pruebas, producción) tiene su panel, su base y su sitio.
const PRUEBAS = {
  VERCEL_ENV: 'preview',
  VERCEL_TARGET_ENV: 'dev',
  NEXT_PUBLIC_SITE_URL: 'https://coleccion-inbal-dev.vercel.app',
}
const PRODUCCION = {
  VERCEL_ENV: 'production',
  VERCEL_TARGET_ENV: 'production',
  NEXT_PUBLIC_SITE_URL: 'https://coleccion-inbal.vercel.app',
}

describe('ambiente del panel', () => {
  it('reconoce producción, pruebas y local por las variables de Vercel', () => {
    expect(claveAmbiente(PRODUCCION)).toBe('produccion')
    expect(claveAmbiente(PRUEBAS)).toBe('pruebas')
    // Sin VERCEL_TARGET_ENV (proyectos viejos) basta VERCEL_ENV.
    expect(claveAmbiente({ VERCEL_ENV: 'production' })).toBe('produccion')
    expect(claveAmbiente({ VERCEL_ENV: 'preview' })).toBe('pruebas')
    expect(claveAmbiente({})).toBe('local')
    expect(claveAmbiente({ VERCEL_TARGET_ENV: '  ' })).toBe('local')
  })

  it('en pruebas avisa que lo publicado solo se ve en el sitio de pruebas', () => {
    const a = ambienteActual(PRUEBAS)
    expect(a).toMatchObject({
      clave: 'pruebas',
      nombre: 'Ambiente de pruebas',
      sitio: 'coleccion-inbal-dev.vercel.app',
      sitioPublico: 'coleccion-inbal.vercel.app',
    })
    expect(a.aviso).toContain('solo se ven en coleccion-inbal-dev.vercel.app')
    expect(a.aviso).toContain('El sitio público (coleccion-inbal.vercel.app) tiene su propio panel')
    expect(destinoEnlace(PRUEBAS)).toBe('coleccion-inbal-dev.vercel.app (pruebas)')
  })

  it('el sitio público que se nombra se puede cambiar con SITIO_PUBLICO_URL', () => {
    const a = ambienteActual({ ...PRUEBAS, SITIO_PUBLICO_URL: 'https://coleccion.inba.gob.mx/' })
    expect(a.sitioPublico).toBe('coleccion.inba.gob.mx')
  })

  it('en producción nombra el sitio público', () => {
    const a = ambienteActual(PRODUCCION)
    expect(a).toMatchObject({ clave: 'produccion', nombre: 'Sitio público' })
    expect(a.aviso).toBe('Lo que publiques aquí se ve en coleccion-inbal.vercel.app.')
    expect(destinoEnlace(PRODUCCION)).toBe('coleccion-inbal.vercel.app')
  })

  it('en local usa NEXT_PUBLIC_SITE_URL o localhost:3000', () => {
    expect(ambienteActual({ NEXT_PUBLIC_SITE_URL: 'http://localhost:3320' })).toMatchObject({
      clave: 'local',
      nombre: 'Ambiente local',
      sitio: 'localhost:3320',
      aviso: 'Los cambios solo se ven en localhost:3320.',
    })
    expect(ambienteActual({}).sitio).toBe('localhost:3000')
    expect(destinoEnlace({})).toBe('localhost:3000')
  })

  it('saca el dominio de una URL o de un texto sin protocolo', () => {
    expect(dominio('https://coleccion-inbal-dev.vercel.app/admin')).toBe(
      'coleccion-inbal-dev.vercel.app',
    )
    expect(dominio('http://localhost:3000')).toBe('localhost:3000')
    expect(dominio('localhost:3000')).toBe('localhost:3000')
    expect(dominio('ftp://ejemplo.mx/x')).toBe('ejemplo.mx')
    expect(dominio('https://[mal')).toBe('[mal')
    expect(dominio('')).toBe('')
    expect(dominio(undefined)).toBe('')
  })
})

describe('enlaces del panel al sitio', () => {
  it('la vista previa de una obra es relativa: abre el sitio del mismo ambiente', () => {
    expect(rutaVistaPreviaObra('99061109')).toBe('/vista-previa?clave=99061109')
    expect(rutaVistaPreviaObra(12345)).toBe('/vista-previa?clave=12345')
    expect(rutaVistaPreviaObra('a b')).toBe('/vista-previa?clave=a%20b')
    expect(rutaVistaPreviaObra('PE-00125')).toBe('/vista-previa?clave=PE-00125')
    expect(rutaVistaPreviaObra(undefined)).toBeNull()
    expect(rutaVistaPreviaObra('')).toBeNull()
  })

  it('acervos y curadurías también, con su slug', () => {
    expect(rutaContenido('acervos', 'munal')).toBe('/acervos/munal')
    expect(rutaContenido('curadurias', 'paisaje')).toBe('/curadurias/paisaje')
    expect(rutaContenido('acervos', '')).toBeNull()
    expect(rutaContenido('acervos', undefined)).toBeNull()
  })
})
