import { es } from '@payloadcms/translations/languages/es'
import { describe, expect, it } from 'vitest'

import { aOracion, mezclarTextos, textosEnOracion } from '@/lib/textos-panel'

describe('aOracion', () => {
  it('deja mayúscula solo al inicio', () => {
    expect(aOracion('Forzar Desbloqueo')).toBe('Forzar desbloqueo')
    expect(aOracion('Restablecer tu Contraseña')).toBe('Restablecer tu contraseña')
    expect(aOracion('O')).toBe('O')
  })

  it('respeta siglas, nombres propios y variables', () => {
    expect(aOracion('Generar Nueva Clave API')).toBe('Generar nueva clave API')
    expect(aOracion('Configuración de Payload')).toBe('Configuración de Payload')
    expect(aOracion('Buscar por {{label}}')).toBe('Buscar por {{label}}')
  })

  it('vuelve a poner mayúscula después de un punto', () => {
    expect(aOracion('Nueva Clave de API Generada. Una Copia')).toBe(
      'Nueva clave de API generada. Una copia',
    )
  })
})

describe('textosEnOracion y mezclarTextos', () => {
  it('recorre todo el árbol y lo propio gana', () => {
    const base = textosEnOracion({ a: { x: 'Mostrar Todo', y: 'Uno Dos' } })
    expect(mezclarTextos(base, { a: { y: 'Propio' } })).toEqual({
      a: { x: 'Mostrar todo', y: 'Propio' },
    })
  })

  it('los textos de Payload ya no traen estilo de título', () => {
    const t = textosEnOracion(es.translations as never) as Record<string, Record<string, string>>
    expect(t.authentication.forceUnlock).toBe('Forzar desbloqueo')
    expect(t.authentication.newPassword).toBe('Nueva contraseña')
    expect(t.fields.collapseAll).toBe('Contraer todo')
  })
})
