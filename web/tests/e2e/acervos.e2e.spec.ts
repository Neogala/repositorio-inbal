import { expect, test } from '@playwright/test'

// Requiere las obras del prototipo cargadas: npm run importar:prototipo

// INBAL-303: búsqueda y filtros dentro de la página de cada acervo, sin salir a /obras.
test.describe('Acervo', () => {
  const total = (page: import('@playwright/test').Page) =>
    page.getByRole('search', { name: 'Buscar en este acervo' }).getByRole('status').locator('b')

  test('filtra solo las obras del museo y se puede limpiar', async ({ page }) => {
    await page.goto('/acervos/mam')
    const inicial = Number(await total(page).textContent())
    expect(inicial).toBeGreaterThan(1)

    const disciplina = page.getByLabel('Disciplina', { exact: true })
    const opcion = (await disciplina.locator('option').nth(1).getAttribute('value'))!
    await disciplina.selectOption(opcion)
    await expect(page).toHaveURL(/\/acervos\/mam\?disciplina=/)
    await expect(total(page)).not.toHaveText(String(inicial))
    // Todas las tarjetas siguen siendo del MAM.
    const tarjetas = page.locator('section[aria-labelledby="obras-acervo"] a[href^="/obras/"]')
    await expect(tarjetas.first()).toBeVisible()

    await page.getByRole('button', { name: 'Limpiar filtros' }).click()
    await expect(page).toHaveURL(/\/acervos\/mam(#obras-acervo)?$/)
    await expect(total(page)).toHaveText(String(inicial))
  })

  test('busca por texto y rango de años dentro del acervo', async ({ page }) => {
    await page.goto('/acervos/mam')
    const inicial = Number(await total(page).textContent())
    await page.getByLabel('Buscar en el acervo').fill('zzzz-sin-resultados')
    await expect(page).toHaveURL(/q=zzzz-sin-resultados/)
    await expect(page.getByText('No hay obras de este acervo con esos filtros')).toBeVisible()
    await page.getByLabel('Buscar en el acervo').fill('')
    await expect(total(page)).toHaveText(String(inicial))

    // Campo numérico, ya no una lista de años (INBAL-341): se escribe y se aplica con Enter.
    const desde = page.getByLabel('Desde el año')
    const anio = '1900'
    await desde.fill(anio)
    await desde.press('Enter')
    await expect(page).toHaveURL(new RegExp(`desde=${anio}`))
    // La liga a la galería general lleva los mismos filtros y el museo.
    const galeria = await page
      .getByRole('link', { name: 'Abrir en la galería general →' })
      .getAttribute('href')
    expect(galeria).toContain('museo=MAM')
    expect(galeria).toContain(`desde=${anio}`)
  })
})
