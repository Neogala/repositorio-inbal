import { expect, test } from '@playwright/test'

import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

// El inicio de sesión tiene un ojo para ver la contraseña, y se puede entrar después de usarlo.
test.describe('Ver la contraseña al iniciar sesión', () => {
  test.beforeAll(async () => {
    await seedTestUser()
  })
  test.afterAll(async () => {
    await cleanupTestUser()
  })

  test('el ojo muestra y oculta la contraseña sin impedir entrar', async ({ page }) => {
    await page.goto('/admin/login')
    await page.fill('#field-email', testUser.email)
    const password = page.locator('#field-password')
    await password.fill(testUser.password)
    const ojo = page.getByRole('button', { name: 'Mostrar contraseña' })
    await expect(ojo).toBeVisible()
    await ojo.click()
    await expect(password).toHaveAttribute('type', 'text')
    await expect(page.getByRole('button', { name: 'Ocultar contraseña' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await page.getByRole('button', { name: 'Ocultar contraseña' }).click()
    await expect(password).toHaveAttribute('type', 'password')
    await page.click('button[type="submit"]')
    await expect(page.getByRole('heading', { name: /^Hola/ })).toBeVisible({ timeout: 20_000 })
  })
})
