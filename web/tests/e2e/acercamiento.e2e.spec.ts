import AxeBuilder from '@axe-core/playwright'
import { devices, expect, test, type Locator, type Page } from '@playwright/test'
import { getPayload } from 'payload'
import { randomBytes } from 'crypto'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

// INBAL-269: el editor elige con el ratón, el dedo o el teclado qué zona de la obra se
// amplía en un detalle del recorrido, y el recorrido público acerca justo esa zona.
// Requiere las obras del prototipo cargadas (npm run importar:prototipo).

const api = (page: Page, metodo: string, ruta: string, datos?: unknown) =>
  page.evaluate(
    async ([m, r, d]) => {
      const res = await fetch(r as string, {
        method: m as string,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: d === undefined ? undefined : JSON.stringify(d),
      })
      return { ok: res.ok, status: res.status, json: await res.json().catch(() => null) }
    },
    [metodo, ruta, datos],
  )

const campo = (page: Page, nombre: 'x' | 'y' | 'zoom') =>
  page.locator(`#field-capitulos__0__paradas__0__detalles__1__${nombre}`)

async function leerCampos(page: Page) {
  return {
    x: Number(await campo(page, 'x').inputValue()),
    y: Number(await campo(page, 'y').inputValue()),
    zoom: Number(await campo(page, 'zoom').inputValue()),
  }
}

// El recuadro dibujado debe ser lo que deja a la vista scale(zoom) con origen en X% Y%.
async function revisarRecuadro(selector: Locator, v: { x: number; y: number; zoom: number }) {
  const cuadro = (await selector.locator('.inbal-acerca__cuadro').first().boundingBox())!
  const recuadro = (await selector.locator('.inbal-acerca__recuadro').boundingBox())!
  const lado = 1 / v.zoom
  expect((recuadro.x - cuadro.x) / cuadro.width).toBeCloseTo((v.x / 100) * (1 - lado), 1)
  expect((recuadro.y - cuadro.y) / cuadro.height).toBeCloseTo((v.y / 100) * (1 - lado), 1)
  expect(recuadro.width / cuadro.width).toBeCloseTo(lado, 1)
}

async function abrirSelector(page: Page, id: number | string) {
  await page.goto(`/admin/collections/curadurias/${id}`)
  await page.locator('.tabs-field__tab-button', { hasText: 'Recorrido' }).click()
  // Capítulos, obras y detalles empiezan plegados.
  const selectores = page.locator('.inbal-acerca')
  const selector = selectores.nth(1)
  // Capítulos, luego obras, luego detalles: cada nivel aparece al abrir el anterior.
  for (let nivel = 1; nivel <= 3; nivel++) {
    const botones = page.getByRole('button', { name: 'Mostrar Todo' })
    // Si el panel recuerda los bloques abiertos, ya puede haber más botones.
    await expect.poll(() => botones.count()).toBeGreaterThanOrEqual(nivel)
    await botones.nth(nivel - 1).click()
  }
  await expect(selectores).toHaveCount(2)
  await expect(selector.locator('img.inbal-acerca__foto').first()).toBeVisible({ timeout: 15_000 })
  return selector
}

test.describe('Panel: selector del acercamiento en curadurías', () => {
  test.describe.configure({ mode: 'serial' })
  let id: number | null = null
  const slug = `acercamiento-e2e-${randomBytes(3).toString('hex')}`

  test.beforeAll(async () => {
    await seedTestUser()
  })

  test.afterAll(async () => {
    if (id) {
      const payload = await getPayload({ config })
      await payload.delete({ collection: 'curadurias', id, overrideAccess: true })
    }
    await cleanupTestUser()
  })

  test('elegir la zona con el ratón y el teclado, guardar y verla en el recorrido', async ({ page }) => {
    await login({ page, user: testUser })
    const { json: obras } = await api(
      page,
      'GET',
      '/api/obras?limit=1&depth=0&where[imagen][exists]=true&where[publicada][equals]=true&where[derechos][not_equals]=restringida',
    )
    const obra = obras.docs[0]
    const crear = await api(page, 'POST', '/api/curadurias', {
      titulo: 'Acercamiento de prueba',
      slug,
      intro: 'Prueba del selector de acercamientos',
      acervo: 'MAM',
      portada: obra.imagen,
      publicada: true,
      capitulos: [
        {
          num: 'I',
          titulo: 'Capítulo de prueba',
          paradas: [
            {
              obra: obra.id,
              texto: 'Texto curatorial de prueba',
              detalles: [
                { x: 50, y: 50, zoom: 1, caption: 'La obra completa' },
                { x: 50, y: 50, zoom: 1, caption: 'Detalle de prueba', nota: 'Nota del detalle' },
              ],
            },
          ],
        },
      ],
    })
    expect(crear.json.errors).toBeUndefined()
    id = crear.json.doc.id

    const selector = await abrirSelector(page, id!)
    const zoom = selector.getByLabel('Acercamiento', { exact: true })
    await expect(zoom).toHaveValue('1')

    // Barra: acercar a 2.5x desde el centro.
    await zoom.fill('2.5')
    await expect.poll(() => leerCampos(page)).toEqual({ x: 50, y: 50, zoom: 2.5 })

    // Ratón: arrastrar el recuadro hacia abajo a la derecha.
    const recuadro = selector.locator('.inbal-acerca__recuadro')
    await recuadro.scrollIntoViewIfNeeded()
    const caja = (await recuadro.boundingBox())!
    await page.mouse.move(caja.x + caja.width / 2, caja.y + caja.height / 2)
    await page.mouse.down()
    await page.mouse.move(caja.x + caja.width / 2 + 60, caja.y + caja.height / 2 + 40, { steps: 6 })
    await page.mouse.up()
    const trasArrastre = await leerCampos(page)
    expect(trasArrastre.zoom).toBe(2.5)
    expect(trasArrastre.x).toBeGreaterThan(60)
    expect(trasArrastre.y).toBeGreaterThan(55)

    // Teclado: una flecha mueve un punto; Mayúsculas + flecha, diez.
    await recuadro.focus()
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Shift+ArrowUp')
    const elegido = await leerCampos(page)
    expect(elegido).toEqual({ x: trasArrastre.x - 1, y: trasArrastre.y - 10, zoom: 2.5 })
    await revisarRecuadro(selector, elegido)
    await expect(selector.locator('.inbal-acerca__estado')).toContainText(`X ${elegido.x}, Y ${elegido.y}`)

    // Sin fallas de accesibilidad (WCAG 2.2 AA) en el selector.
    const { violations } = await new AxeBuilder({ page })
      .include('.inbal-acerca')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])

    // Los números se pueden escribir a mano y el selector los sigue.
    await campo(page, 'zoom').fill('3')
    await expect(zoom).toHaveValue('3')
    const final = { ...elegido, zoom: 3 }
    await revisarRecuadro(selector, final)

    // Vista previa: la misma transformación que usa el recorrido.
    for (const tipo of ['computadora', 'celular']) {
      const vista = selector.locator(`[data-testid="vista-acercamiento-${tipo}"] img`)
      expect(await vista.evaluate((el) => [el.style.transformOrigin, el.style.transform])).toEqual([
        `${final.x}% ${final.y}%`,
        `scale(${final.zoom})`,
      ])
    }

    await page.getByRole('button', { name: 'Guardar' }).first().click()
    await expect(page.locator('[data-sonner-toast]').first()).toBeVisible({ timeout: 15_000 })
    await expect
      .poll(async () => {
        const { json } = await api(page, 'GET', `/api/curadurias/${id}?depth=0`)
        const d = json.capitulos[0].paradas[0].detalles[1]
        return { x: d.x, y: d.y, zoom: d.zoom }
      })
      .toEqual(final)

    // Recorrido público: al llegar al detalle, la imagen acerca exactamente esa zona.
    await page.goto(`/curadurias/${slug}`)
    const paso = page.locator('[data-paso="1"]')
    await paso.scrollIntoViewIfNeeded()
    await paso.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    const imagen = page.locator('section[class*="tour"] img').first()
    await expect
      .poll(() => imagen.evaluate((el) => [el.style.transformOrigin, el.style.transform]))
      .toEqual([`${final.x}% ${final.y}%`, `scale(${final.zoom})`])
  })

  test('en celular se elige la zona con el dedo', async ({ browser }) => {
    test.skip(!id, 'Depende de la curaduría que crea la prueba anterior')
    const { defaultBrowserType: _tipo, ...iphone } = devices['iPhone 13']
    const contexto = await browser.newContext(iphone)
    const page = await contexto.newPage()
    try {
      await login({ page, user: testUser })
      const selector = await abrirSelector(page, id!)
      // Nada se sale del ancho de la pantalla.
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

      const cuadro = selector.locator('.inbal-acerca__cuadro').first()
      await cuadro.scrollIntoViewIfNeeded()
      const c = (await cuadro.boundingBox())!

      // Tocar fuera del recuadro lo lleva ahí (aquí, a la esquina superior izquierda).
      await page.touchscreen.tap(c.x + c.width * 0.05, c.y + c.height * 0.05)
      await expect.poll(() => leerCampos(page)).toEqual({ x: 0, y: 0, zoom: 3 })

      // Arrastrar con el dedo: eventos táctiles reales del navegador, no del ratón.
      const cdp = await contexto.newCDPSession(page)
      const deslizar = async (x0: number, y0: number, x1: number, y1: number) => {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] })
        for (let i = 1; i <= 8; i++)
          await cdp.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: [{ x: x0 + ((x1 - x0) * i) / 8, y: y0 + ((y1 - y0) * i) / 8 }],
          })
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      }
      const r = (await selector.locator('.inbal-acerca__recuadro').boundingBox())!
      await deslizar(r.x + r.width / 2, r.y + r.height / 2, r.x + r.width / 2 + c.width * 0.7, r.y + r.height / 2 + c.height * 0.7)
      await expect.poll(() => leerCampos(page)).toEqual({ x: 100, y: 100, zoom: 3 })

      // La esquina del recuadro, hacia dentro, acerca más (hasta 4x).
      const e = (await selector.locator('.inbal-acerca__esquina').boundingBox())!
      await deslizar(e.x + e.width / 2, e.y + e.height / 2, e.x - c.width * 0.2, e.y - c.height * 0.2)
      const despues = await leerCampos(page)
      expect(despues.zoom).toBe(4)
      await revisarRecuadro(selector, despues)
    } finally {
      await contexto.close()
    }
  })
})
