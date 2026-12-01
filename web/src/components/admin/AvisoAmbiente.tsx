import { ambienteActual } from '@/lib/ambiente'

// INBAL-320: franja arriba del panel que dice en qué ambiente se trabaja y en qué sitio
// se ve lo que se publica. Cada ambiente tiene su propio panel, base y Storage: lo que
// se publica en el de pruebas no llega al sitio público. Componente de servidor: lee
// las variables al pedir la página (ver lib/ambiente.ts). En producción no se muestra
// arriba (el panel es el del sitio público); sí en el inicio de sesión, discreta.
export function AvisoAmbiente() {
  const ambiente = ambienteActual()
  if (ambiente.clave === 'produccion') return null
  return (
    <div
      className={`inbal-ambiente inbal-ambiente--${ambiente.clave}`}
      role="note"
      aria-label="Ambiente del panel"
      data-ambiente={ambiente.clave}
    >
      <b>{ambiente.nombre}.</b> <span>{ambiente.aviso}</span>{' '}
      <a href="/" target="_blank" rel="noopener">
        Abrir {ambiente.sitio}
      </a>
    </div>
  )
}

export function AvisoAmbienteLogin() {
  const ambiente = ambienteActual()
  return (
    <p
      className={`inbal-ambiente-login inbal-ambiente-login--${ambiente.clave}`}
      role="note"
      data-ambiente={ambiente.clave}
    >
      <b>{ambiente.nombre}</b>
      <span>{ambiente.aviso}</span>
    </p>
  )
}
