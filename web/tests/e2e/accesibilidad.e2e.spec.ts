import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// Auditoría automática WCAG 2.2 AA (axe) de las páginas públicas, en escritorio y
// en celular. Requiere las obras del prototipo cargadas: npm run importar:prototipo

const RUTAS = [
  '/',
  '/obras',
  '/acervos',
  '/curadurias',
  '/artistas',
  '/investigacion?todas=1',
  // INBAL-324: el aviso de rango invertido junto a los campos de año.
  '/investigacion?min=2000&max=1900',
  '/pagina-que-no-existe',
]

// Páginas de detalle: se abren desde su lista para no depender de una clave fija.
const DETALLES = [
  ['una ficha de obra', '/obras', 'a[href^="/obras/"]'],
  // INBAL-321: las migas y "Volver a Obras" apuntan al listado con búsqueda y filtros.
  ['una ficha de obra desde una búsqueda', '/obras?q=Frida&museo=MAM', 'a[href^="/obras/"]'],
  ['un acervo', '/acervos', 'a[href^="/acervos/"]'],
  ['un recorrido', '/curadurias', 'a[href^="/curadurias/"]'],
] as const

const auditar = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze()
  return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)
}

for (const ancho of [1280, 375]) {
  test.describe(`Accesibilidad a ${ancho} px`, () => {
    test.use({ viewport: { width: ancho, height: 900 } })

    for (const ruta of RUTAS) {
      test(`sin fallas de axe en ${ruta}`, async ({ page }) => {
        await page.goto(ruta, { waitUntil: 'networkidle' })
        expect(await auditar(page)).toEqual([])
      })
    }

    for (const [nombre, lista, enlace] of DETALLES) {
      test(`sin fallas de axe en ${nombre}`, async ({ page }) => {
        await page.goto(lista)
        await page.locator(enlace).first().click()
        await page.waitForURL((u) => u.pathname !== new URL(lista, u).pathname)
        await page.waitForLoadState('networkidle')
        expect(await auditar(page)).toEqual([])
      })
    }
  })
}
