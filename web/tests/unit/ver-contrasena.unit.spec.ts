// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import { agregarOjo, limpiarOjosSueltos } from '@/components/admin/VerContrasena'

describe('ojo para ver la contraseña', () => {
  function campo() {
    document.body.innerHTML =
      '<form><div class="field"><input type="password" name="password" /></div></form>'
    return document.querySelector('input')!
  }

  it('agrega un solo botón accesible junto al campo', () => {
    const input = campo()
    agregarOjo(input)
    agregarOjo(input)
    const botones = document.querySelectorAll('button.inbal-ojo')
    expect(botones).toHaveLength(1)
    const b = botones[0] as HTMLButtonElement
    expect(b.type).toBe('button')
    expect(b.getAttribute('aria-label')).toBe('Mostrar contraseña')
    expect(b.getAttribute('aria-pressed')).toBe('false')
    expect(input.parentElement!.classList.contains('inbal-ojo__campo')).toBe(true)
  })

  it('muestra y oculta lo escrito; al enviar vuelve a ocultarse', () => {
    const input = campo()
    agregarOjo(input)
    const b = document.querySelector<HTMLButtonElement>('button.inbal-ojo')!
    b.click()
    expect(input.type).toBe('text')
    expect(b.getAttribute('aria-label')).toBe('Ocultar contraseña')
    expect(b.getAttribute('aria-pressed')).toBe('true')
    b.click()
    expect(input.type).toBe('password')
    b.click()
    input.form!.dispatchEvent(new Event('submit'))
    expect(input.type).toBe('password')
  })

  it('no se agrega al campo de Usuarios, que ya trae sus botones', () => {
    document.body.innerHTML =
      '<div class="inbal-contrasena"><input type="password" /><button>Generar</button></div>'
    agregarOjo(document.querySelector('input')!)
    expect(document.querySelectorAll('button.inbal-ojo')).toHaveLength(0)
  })

  it('si el campo se vuelve a montar no se duplica y se quitan los botones sueltos', () => {
    const input = campo()
    agregarOjo(input)
    // Payload reemplaza el campo por uno nuevo: el botón viejo queda suelto.
    const nuevo = document.createElement('input')
    nuevo.type = 'password'
    input.replaceWith(nuevo)
    agregarOjo(nuevo)
    limpiarOjosSueltos()
    expect(document.querySelectorAll('button.inbal-ojo')).toHaveLength(1)
    expect(nuevo.nextElementSibling?.classList.contains('inbal-ojo')).toBe(true)
  })
})
