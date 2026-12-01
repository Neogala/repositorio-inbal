import { expect, test, type Page } from '@playwright/test'
import { randomBytes } from 'crypto'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

// Alta y edición de usuarios desde el modal propio de la lista.
const nuevo = `e2e-modal-${randomBytes(4).toString('hex')}@coleccion-inbal.test`
// Con CAPTURAS=<carpeta> guarda imágenes del modal para revisarlo a ojo.
const capturas = process.env.CAPTURAS

async function capturar(page: Page, nombre: string) {
  if (!capturas) return
  // Después de la animación de entrada del modal.
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${capturas}/${nombre}.png` })
}

test.describe('Modal de usuarios', () => {
  test.describe.configure({ mode: 'serial' })
  let page: Page

  test.beforeAll(async ({ browser }) => {
    await seedTestUser()
    page = await browser.newPage()
    await login({ page, user: testUser })
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    await payload.delete({
      collection: 'users',
      where: { email: { equals: nuevo } },
      overrideAccess: true,
    })
    await cleanupTestUser()
  })

  test('crea un usuario y pide al menos 12 caracteres', async () => {
    await page.goto('/admin/collections/users')
    await page.getByRole('button', { name: '+ Nuevo usuario' }).click()
    const modal = page.getByRole('dialog', { name: 'Nuevo usuario' })
    await expect(modal).toBeVisible()
    await expect(modal.getByLabel('Nombre', { exact: true })).toBeFocused()
    await capturar(page, '1-nuevo')

    await modal.getByLabel('Nombre', { exact: true }).fill('Editora de prueba')
    await modal.getByLabel('Correo').fill(nuevo)
    await modal.getByLabel('Contraseña inicial').fill('corta123')
    await modal.getByRole('button', { name: 'Crear usuario' }).click()
    await expect(modal.getByText('La contraseña debe tener al menos 12 caracteres.')).toBeVisible()
    await capturar(page, '2-error')

    await modal.getByRole('button', { name: 'Generar' }).click()
    await expect(modal.getByLabel('Contraseña inicial')).toHaveValue(/^.{16}$/)
    await modal.getByRole('button', { name: 'Crear usuario' }).click()
    await expect(modal).toBeHidden()
    await expect(page.getByRole('button', { name: /Editora de prueba/ })).toBeVisible()
  })

  test('desactiva la cuenta desde el modal', async () => {
    await page.getByRole('button', { name: /Editora de prueba/ }).click()
    const modal = page.getByRole('dialog', { name: 'Editora de prueba' })
    await expect(modal.getByRole('switch', { name: /Cuenta activa/ })).toBeChecked()
    await capturar(page, '3-editar')
    await modal.getByText('Cuenta activa').click()
    await modal.getByRole('button', { name: 'Guardar' }).click()
    await expect(modal).toBeHidden()
    const fila = page.getByRole('button', { name: /Editora de prueba/ })
    await expect(fila.getByText('Desactivada')).toBeVisible()
    await capturar(page, '5-lista')
    if (capturas) {
      // Ancho de una laptop de 15": la ayuda va a la derecha de la lista.
      await page.setViewportSize({ width: 1470, height: 900 })
      await capturar(page, '6-lista-ancha')
      await page.setViewportSize({ width: 1280, height: 720 })
    }
  })

  test('el superadministrador da el permiso de exportar a Excel', async () => {
    // INBAL-327: casilla por usuario; una cuenta nueva empieza sin ella.
    await page.getByRole('button', { name: /Editora de prueba/ }).click()
    const modal = page.getByRole('dialog', { name: 'Editora de prueba' })
    const exportar = modal.getByRole('switch', { name: /Puede exportar a Excel/ })
    await expect(exportar).not.toBeChecked()
    await modal.getByText('Puede exportar a Excel').click()
    await expect(exportar).toBeChecked()
    await modal.getByRole('button', { name: 'Guardar' }).click()
    await expect(modal).toBeHidden()
    const payload = await getPayload({ config })
    await expect
      .poll(async () => {
        const { docs } = await payload.find({
          collection: 'users',
          where: { email: { equals: nuevo } },
          depth: 0,
          overrideAccess: true,
        })
        return docs[0]?.exportaExcel
      })
      .toBe(true)
    // La bitácora de permisos lo registra.
    const { docs } = await payload.find({
      collection: 'bitacora',
      where: {
        accion: { equals: 'permisos' },
        cuenta: { like: nuevo },
        resumen: { like: 'Exporta a Excel: No → Sí' },
      },
      overrideAccess: true,
    })
    expect(docs.length).toBeGreaterThan(0)
  })

  test('busca y filtra la lista', async () => {
    await page.getByPlaceholder('Nombre o correo').fill('editora')
    await expect(page.locator('.inbal-usuario')).toHaveCount(1)
    await page.getByPlaceholder('Nombre o correo').fill('')
    await page.getByRole('button', { name: /^Desactivadas/ }).click()
    await expect(page.locator('.inbal-usuario')).toHaveCount(1)
    await expect(page.locator('.inbal-usuario').getByText('Editora de prueba')).toBeVisible()
    await page.getByRole('button', { name: /^Todos/ }).click()
  })

  test('en su propia cuenta no puede cambiar rol ni desactivarse', async () => {
    await page.getByRole('button', { name: new RegExp(testUser.email.split('@')[0]) }).click()
    const modal = page.getByRole('dialog')
    await expect(modal.getByRole('switch')).toBeDisabled()
    await expect(modal.getByRole('radio', { name: /Editor/ })).toBeDisabled()
    await capturar(page, '4-yo')
    await page.keyboard.press('Escape')
    await expect(modal).toBeHidden()
  })
})
