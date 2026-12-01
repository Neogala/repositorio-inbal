'use client'

// Botón de ojo en los campos de contraseña del panel (inicio de sesión, recuperar contraseña,
// cambiar contraseña en la cuenta o al crear usuarios). Payload no trae la opción y sus campos
// no se pueden reemplazar en esas pantallas, así que se agrega el botón a cada
// input[type=password] que aparece. Muestra u oculta lo escrito; vuelve a ocultarse al enviar.
import { useEffect, type ReactNode } from 'react'

const OJO =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>'
const OJO_TACHADO =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.9 10.9 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2M6.6 6.6A17.4 17.4 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>'

const MARCA = 'inbalOjo'

function mostrar(input: HTMLInputElement, boton: HTMLButtonElement, visible: boolean) {
  input.type = visible ? 'text' : 'password'
  boton.setAttribute('aria-pressed', String(visible))
  boton.setAttribute('aria-label', visible ? 'Ocultar contraseña' : 'Mostrar contraseña')
  boton.title = visible ? 'Ocultar contraseña' : 'Mostrar contraseña'
  boton.innerHTML = visible ? OJO_TACHADO : OJO
}

export function agregarOjo(input: HTMLInputElement) {
  // El campo de contraseña de Usuarios ya trae sus propios botones (Mostrar, Generar).
  if (!input.parentElement || input.closest('.inbal-contrasena')) return
  // Si Payload volvió a montar el campo, se reutiliza el botón que ya estaba junto a él.
  const siguiente = input.nextElementSibling
  if (input.dataset[MARCA] && siguiente?.classList.contains('inbal-ojo')) return
  input.dataset[MARCA] = '1'
  const boton =
    siguiente instanceof HTMLButtonElement && siguiente.classList.contains('inbal-ojo')
      ? siguiente
      : document.createElement('button')
  boton.type = 'button'
  boton.className = 'inbal-ojo'
  mostrar(input, boton, false)
  boton.onclick = () => {
    mostrar(input, boton, input.type === 'password')
    input.focus()
  }
  input.parentElement.classList.add('inbal-ojo__campo')
  if (boton !== siguiente) input.insertAdjacentElement('afterend', boton)
  // Al enviar el formulario vuelve a ocultarse (el navegador no guarda la contraseña visible).
  input.form?.addEventListener('submit', () => mostrar(input, boton, false))
}

/** Quita los botones que quedaron sin campo al lado (Payload rehízo el campo en otro lugar). */
export function limpiarOjosSueltos() {
  document.querySelectorAll<HTMLButtonElement>('button.inbal-ojo').forEach((b) => {
    const previo = b.previousElementSibling
    if (!(previo instanceof HTMLInputElement) || !previo.dataset[MARCA]) b.remove()
  })
}

export function VerContrasena({ children }: { children?: ReactNode }) {
  useEffect(() => {
    const revisar = () => {
      document
        .querySelectorAll<HTMLInputElement>('input[type="password"]')
        .forEach((i) => agregarOjo(i))
      limpiarOjosSueltos()
    }
    revisar()
    const observador = new MutationObserver(revisar)
    observador.observe(document.body, { childList: true, subtree: true })
    return () => observador.disconnect()
  }, [])
  return <>{children}</>
}
