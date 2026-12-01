import { describe, expect, it } from 'vitest'

import { urlInsercion } from '@/lib/video'

describe('urlInsercion', () => {
  it('acepta las formas comunes de una liga de YouTube', () => {
    const esperado = 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'
    for (const liga of [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://youtube.com/watch?list=abc&v=dQw4w9WgXcQ&t=10',
      'https://youtu.be/dQw4w9WgXcQ?si=xyz',
      'https://m.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com/shorts/dQw4w9WgXcQ',
      ' https://www.youtube.com/embed/dQw4w9WgXcQ ',
    ])
      expect(urlInsercion(liga)).toBe(esperado)
  })

  it('acepta Vimeo y conserva la clave de un video no listado', () => {
    expect(urlInsercion('https://vimeo.com/123456789')).toBe(
      'https://player.vimeo.com/video/123456789?dnt=1',
    )
    expect(urlInsercion('https://vimeo.com/123456789/abcdef1234')).toBe(
      'https://player.vimeo.com/video/123456789?h=abcdef1234&dnt=1',
    )
    expect(urlInsercion('https://player.vimeo.com/video/123456789')).toBe(
      'https://player.vimeo.com/video/123456789?dnt=1',
    )
  })

  it('rechaza cualquier otra dirección', () => {
    for (const liga of [
      '',
      'hola',
      'http://youtu.be/dQw4w9WgXcQ',
      'https://youtube.com.ejemplo.com/watch?v=dQw4w9WgXcQ',
      'https://ejemplo.com/https://youtu.be/dQw4w9WgXcQ',
      'https://youtu.be/corto',
      'javascript:alert(1)',
    ])
      expect(urlInsercion(liga)).toBeNull()
  })
})
