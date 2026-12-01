'use client'

import { useEffect } from 'react'

import { borrarCopiasAlSalir } from '@/lib/copia-obra'

// Antes del formulario de login: termina de cerrar la sesión. Ver lib/copia-obra.
export function LimpiarCopias() {
  useEffect(borrarCopiasAlSalir, [])
  return null
}
