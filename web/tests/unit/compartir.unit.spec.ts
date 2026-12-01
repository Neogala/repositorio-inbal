import { describe, expect, it, vi } from 'vitest'

import {
  compartirConSistema,
  copiarTexto,
  enlacesRedes,
  MENSAJES_COMPARTIR,
  metadatosObra,
  sitioPublico,
  urlPublicaObra,
} from '@/lib/compartir'

// INBAL-297: ligas de cada red, vista previa por obra y copia con respaldo.

const SITIO = 'https://coleccion-inbal.vercel.app'

describe('URL pública de la obra', () => {
  it('usa NEXT_PUBLIC_SITE_URL sin diagonal final', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://coleccion-inbal-dev.vercel.app/')
    expect(sitioPublico()).toBe('https://coleccion-inbal-dev.vercel.app')
    expect(urlPublicaObra('3519')).toBe('https://coleccion-inbal-dev.vercel.app/obras/3519')
  })

  it('sin variable cae en localhost', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', '')
    expect(urlPublicaObra('1')).toBe('http://localhost:3000/obras/1')
  })

  it('codifica el SIGROPAM', () => {
    expect(urlPublicaObra('A 12/Ñ', SITIO)).toBe(`${SITIO}/obras/A%2012%2F%C3%91`)
  })
})

describe('enlaces de redes', () => {
  it('Facebook y X llevan la URL codificada y X el título con acentos', () => {
    const url = `${SITIO}/obras/3519`
    const r = enlacesRedes(url, 'Paisaje con gallina & “Niño”')
    expect(r.facebook).toBe(
      'https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Fcoleccion-inbal.vercel.app%2Fobras%2F3519',
    )
    const x = new URL(r.x)
    expect(x.origin + x.pathname).toBe('https://x.com/intent/post')
    expect(x.searchParams.get('url')).toBe(url)
    expect(x.searchParams.get('text')).toBe('Paisaje con gallina & “Niño”')
    expect(r.x).toContain('Ni%C3%B1o')
  })
})

describe('metadatos de la ficha', () => {
  const imagen = {
    src: '/api/media/file/gallina-960.webp',
    width: 960,
    height: 700,
    alt: 'Gallina',
  }

  it('arma Open Graph y Twitter Card con imagen absoluta y URL canónica', () => {
    const m = metadatosObra(
      {
        sigropam: '3519',
        titulo: 'Paisaje con gallina',
        datos: ['Rufino Tamayo', '1930', null, 'Museo de Arte Moderno'],
        imagen,
      },
      SITIO,
    )
    const url = `${SITIO}/obras/3519`
    expect(m.title).toBe('Paisaje con gallina')
    expect(m.description).toBe('Rufino Tamayo · 1930 · Museo de Arte Moderno')
    expect(m.alternates?.canonical).toBe(url)
    expect(m.openGraph).toMatchObject({
      url,
      title: 'Paisaje con gallina',
      siteName: 'Colección Digital INBAL',
      locale: 'es_MX',
      images: [
        {
          url: `${SITIO}/api/media/file/gallina-960.webp`,
          width: 960,
          height: 700,
          alt: 'Gallina',
        },
      ],
    })
    expect(m.twitter).toMatchObject({
      card: 'summary_large_image',
      title: 'Paisaje con gallina',
      images: [{ url: `${SITIO}/api/media/file/gallina-960.webp`, alt: 'Gallina' }],
    })
  })

  it('respeta una imagen que ya es absoluta (almacenamiento externo)', () => {
    const m = metadatosObra(
      {
        sigropam: '1',
        titulo: 'T',
        datos: [],
        imagen: { ...imagen, src: 'https://almacen.example/obra.webp' },
      },
      SITIO,
    )
    expect((m.openGraph?.images as { url: string }[])[0].url).toBe(
      'https://almacen.example/obra.webp',
    )
  })

  it('sin imagen autorizada no expone ninguna y usa la tarjeta chica', () => {
    const m = metadatosObra(
      { sigropam: '2', titulo: 'Restringida', datos: ['Autor'], imagen: null },
      SITIO,
    )
    expect(m.openGraph?.images).toEqual([])
    expect(m.twitter).toMatchObject({ card: 'summary', images: [] })
  })

  it('cada obra lleva su propio título, URL e imagen', () => {
    const a = metadatosObra({ sigropam: '10', titulo: 'A', datos: [], imagen }, SITIO)
    const b = metadatosObra(
      { sigropam: '20', titulo: 'B', datos: [], imagen: { ...imagen, src: '/b.webp' } },
      SITIO,
    )
    expect(a.openGraph?.url).not.toBe(b.openGraph?.url)
    expect(a.openGraph?.title).not.toBe(b.openGraph?.title)
    expect(JSON.stringify(a.openGraph?.images)).not.toBe(JSON.stringify(b.openGraph?.images))
  })
})

function documentoFalso(execCommand?: (c: string) => boolean) {
  const campo = {
    value: '',
    style: {} as Record<string, string>,
    setAttribute: vi.fn(),
    select: vi.fn(),
  }
  const previo = { focus: vi.fn() }
  const doc = {
    createElement: vi.fn(() => campo),
    body: { appendChild: vi.fn(), removeChild: vi.fn() },
    execCommand,
    activeElement: previo,
  }
  return { doc: doc as unknown as Parameters<typeof copiarTexto>[2], campo, previo, raw: doc }
}

describe('copiarTexto', () => {
  it('usa el portapapeles cuando existe', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    expect(await copiarTexto('liga', { writeText }, undefined)).toBe(true)
    expect(writeText).toHaveBeenCalledWith('liga')
  })

  it('si el portapapeles se niega, copia con el campo oculto y devuelve el foco', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('NotAllowedError'))
    const exec = vi.fn(() => true)
    const { doc, campo, previo, raw } = documentoFalso(exec)
    expect(await copiarTexto('liga', { writeText }, doc)).toBe(true)
    expect(campo.value).toBe('liga')
    expect(exec).toHaveBeenCalledWith('copy')
    expect(raw.body.removeChild).toHaveBeenCalledWith(campo)
    expect(previo.focus).toHaveBeenCalled()
  })

  it('sin portapapeles usa el respaldo; si también falla devuelve false', async () => {
    const { doc } = documentoFalso(() => false)
    expect(await copiarTexto('liga', undefined, doc)).toBe(false)
  })

  it('si execCommand lanza, devuelve false y limpia el campo', async () => {
    const { doc, raw } = documentoFalso(() => {
      throw new Error('no')
    })
    expect(await copiarTexto('liga', {}, doc)).toBe(false)
    expect(raw.body.removeChild).toHaveBeenCalled()
  })

  it('sin portapapeles ni respaldo devuelve false', async () => {
    expect(await copiarTexto('liga', undefined, undefined)).toBe(false)
  })
})

describe('compartirConSistema', () => {
  const datos = { title: 'Obra', url: `${SITIO}/obras/1` }

  it('sin Web Share API no está disponible', async () => {
    expect(await compartirConSistema(datos, undefined)).toBe('no-disponible')
  })

  it('abre el menú con título y URL', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    expect(await compartirConSistema(datos, share)).toBe('abierto')
    expect(share).toHaveBeenCalledWith(datos)
  })

  it('cerrar el menú es cancelar, no éxito ni error', async () => {
    const share = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'AbortError' }))
    expect(await compartirConSistema(datos, share)).toBe('cancelado')
  })

  it('cualquier otro rechazo es error', async () => {
    expect(await compartirConSistema(datos, vi.fn().mockRejectedValue(null))).toBe('error')
    const negado = Object.assign(new Error('x'), { name: 'NotAllowedError' })
    expect(await compartirConSistema(datos, vi.fn().mockRejectedValue(negado))).toBe('error')
  })
})

describe('mensajes', () => {
  it('ninguno dice que se publicó', () => {
    const textos = Object.values(MENSAJES_COMPARTIR).map((m) =>
      typeof m === 'function' ? m('Facebook') : m,
    )
    for (const t of textos) expect(t).not.toMatch(/publicad|publicó/i)
    expect(MENSAJES_COMPARTIR.copiado).toBe('Enlace copiado')
    expect(MENSAJES_COMPARTIR.sistema).toMatch(/^Se abrió la opción de compartir/)
  })
})
