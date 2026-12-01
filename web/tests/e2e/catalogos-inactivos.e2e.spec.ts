import { expect, test, type Page } from '@playwright/test'
import { getPayload, type Payload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

// INBAL-326: desactivar un valor de catálogo con fichas vinculadas. Se confirma con el número
// real de fichas, las fichas lo conservan (panel y sitio), se guardan sin cambiarlo y la
// sustitución es una acción aparte con origen, destino y cantidad.
test.describe('Catálogos: valores inactivos', () => {
  test.describe.configure({ mode: 'serial' })
  let page: Page
  let payload: Payload
  const marca = `E2E326${Date.now().toString(36).toUpperCase()}`
  const sig = Date.now().toString().slice(-6)
  const terminos: number[] = []
  const obras: number[] = []
  let valor: { id: number; nombre: string }
  let destino: { id: number; nombre: string }
  let otroInactivo: { id: number; nombre: string }

  const tecnica = async (nombre: string) => {
    const t = await payload.create({
      collection: 'tecnicas',
      data: { nombre: `${nombre} ${marca}`, clave: `${marca}-${terminos.length}` },
      overrideAccess: true,
    })
    terminos.push(t.id)
    return t
  }
  const obra = (id: number) =>
    payload.findByID({ collection: 'obras', id, depth: 0, overrideAccess: true })

  test.beforeAll(async ({ browser }) => {
    payload = await getPayload({ config })
    valor = await tecnica('Temple')
    destino = await tecnica('Encáustica')
    otroInactivo = await tecnica('Fresco')
    await payload.update({
      collection: 'tecnicas',
      id: otroInactivo.id,
      data: { activo: false },
      overrideAccess: true,
    })
    for (const i of [1, 2]) {
      const o = await payload.create({
        collection: 'obras',
        data: {
          sigropam: `326${sig}${i}`,
          titulo: `Obra inactivo ${marca} ${i}`,
          autor: 'Autor de prueba',
          fechaTexto: '1940',
          disciplina: 'Pintura',
          museo: 'MAM',
          derechos: 'libre',
          publicada: true,
          tecnicaCat: valor.id,
        },
        overrideAccess: true,
      })
      obras.push(o.id)
    }
    await seedTestUser()
    page = await (await browser.newContext()).newPage()
    await login({ page, user: testUser })
  })

  test.afterAll(async () => {
    await payload.delete({
      collection: 'obras',
      where: { id: { in: obras } },
      trash: true,
      overrideAccess: true,
    })
    await payload.db.deleteMany({ collection: 'bitacora', where: { obra: { in: obras } } })
    await payload.delete({
      collection: 'tecnicas',
      where: { id: { in: terminos } },
      overrideAccess: true,
    })
    await cleanupTestUser()
  })

  const abrirValor = async (t = valor) => {
    await page.goto('/admin/collections/tecnicas')
    await page.getByPlaceholder(/Nombre, variante o clave/).fill(t.nombre)
    await expect(page.locator('.inbal-registro')).toHaveCount(1)
    await page.locator('.inbal-registro').click()
    const cajon = page.locator('.doc-drawer')
    await expect(cajon.getByRole('checkbox', { name: 'Activo' })).toBeVisible()
    return cajon
  }

  test('desactivar muestra cuántas fichas lo usan; cancelar no cambia nada', async () => {
    const cajon = await abrirValor()
    const casilla = cajon.getByRole('checkbox', { name: 'Activo' })
    await expect(casilla).toBeChecked()

    await casilla.click()
    const aviso = page.getByText(
      'Este valor está asociado a 2 fichas de obra. Si lo desactivas, las fichas conservarán su información, pero el valor dejará de estar disponible para nuevas asignaciones.',
    )
    await expect(aviso).toBeVisible()
    await page.getByRole('button', { name: 'Cancelar' }).click()
    await expect(aviso).toBeHidden()
    await expect(casilla).toBeChecked()
    expect(
      (await payload.findByID({ collection: 'tecnicas', id: valor.id, depth: 0 })).activo,
    ).toBe(true)

    await casilla.click()
    await expect(aviso).toBeVisible()
    await page.getByRole('button', { name: 'Desactivar' }).click()
    await expect(casilla).not.toBeChecked()
    await cajon.getByRole('button', { name: 'Guardar' }).click()
    await expect
      .poll(
        async () =>
          (await payload.findByID({ collection: 'tecnicas', id: valor.id, depth: 0 })).activo,
      )
      .toBe(false)
    for (const id of obras) expect((await obra(id)).tecnicaCat).toBe(valor.id)
  })

  test('la ficha lo muestra como Inactivo en el panel, se guarda sin cambiarlo y el sitio lo muestra sin etiqueta', async () => {
    await page.goto(`/admin/collections/obras/${obras[0]}`)
    // Técnica y título están en la pestaña Ficha, la primera.
    const campo = page.locator('.inbal-termino', { hasText: valor.nombre })
    await expect(campo.locator('.inbal-pill', { hasText: 'Inactivo' })).toBeVisible()

    // Se ofrecen los activos y el que ya tiene; otro valor inactivo no aparece.
    await campo.locator('.rs__control').click()
    await page.keyboard.type(marca)
    await expect(page.locator('.rs__option', { hasText: destino.nombre })).toBeVisible()
    await expect(page.locator('.rs__option', { hasText: otroInactivo.nombre })).toHaveCount(0)

    await page.keyboard.press('Escape')
    await page.locator('#field-titulo').fill(`Obra inactivo ${marca} editada`)
    await page.getByRole('button', { name: 'Guardar' }).first().click()
    await expect
      .poll(async () => (await obra(obras[0])).titulo)
      .toBe(`Obra inactivo ${marca} editada`)
    expect((await obra(obras[0])).tecnicaCat).toBe(valor.id)

    const publica = await (await page.context().browser()!.newContext()).newPage()
    await publica.goto(`/obras/326${sig}1`)
    await expect(publica.getByText(valor.nombre).first()).toBeVisible()
    await expect(publica.getByText('Inactivo', { exact: true })).toHaveCount(0)
    await publica.close()
  })

  test('sustituir en las fichas vinculadas muestra origen, destino y cantidad y pide confirmar', async () => {
    const cajon = await abrirValor()
    const sustituir = cajon.locator('.inbal-sustituir')
    await sustituir.locator('.rs__control').click()
    await page.keyboard.type('Encáustica')
    await page.locator('.rs__option', { hasText: destino.nombre }).click()
    await sustituir.getByRole('button', { name: 'Sustituir en las fichas vinculadas' }).click()
    const resumen = page.getByText(
      `Origen: «${valor.nombre}». Destino: «${destino.nombre}». Fichas afectadas: 2.`,
    )
    await expect(resumen).toBeVisible()

    // Cancelar no mueve nada.
    await page.getByRole('button', { name: 'Cancelar' }).click()
    for (const id of obras) expect((await obra(id)).tecnicaCat).toBe(valor.id)

    await sustituir.getByRole('button', { name: 'Sustituir en las fichas vinculadas' }).click()
    await expect(resumen).toBeVisible()
    await page.getByRole('button', { name: 'Sustituir', exact: true }).click()
    await expect(
      page.getByText(`Listo: 2 fichas de obra ahora tienen «${destino.nombre}».`),
    ).toBeVisible()
    for (const id of obras) {
      const o = await obra(id)
      expect(o.tecnicaCat).toBe(destino.id)
      expect(o.tecnica).toBe(destino.nombre)
    }
    // El origen sigue inactivo; no se borró ni se reactivó.
    expect(
      (await payload.findByID({ collection: 'tecnicas', id: valor.id, depth: 0 })).activo,
    ).toBe(false)
  })
  test('eliminar un valor con fichas se bloquea y dice por qué', async () => {
    // Tras sustituir, el destino tiene las 2 fichas.
    const cajon = await abrirValor(destino)
    await cajon.locator('.doc-controls__popup button, .popup-button').first().click()
    await page
      .getByRole('button', { name: /^Eliminar/ })
      .first()
      .click()
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /Confirmar|Eliminar/ })
      .last()
      .click()
    await expect(
      page.getByText(
        'No se puede eliminar: este valor está asociado a 2 fichas de obra. Sustitúyelo en las fichas vinculadas o desactívalo.',
      ),
    ).toBeVisible()
    await expect(page.getByText(/Alguien más cambió esto/)).toHaveCount(0)
    // Por la API, el mismo motivo.
    const r = await page.request.delete(`/api/tecnicas/${destino.id}`, {
      headers: { origin: new URL(page.url()).origin },
    })
    expect((await r.json()).errors?.[0]?.message).toMatch(/^No se puede eliminar: este valor/)
    expect((await payload.findByID({ collection: 'tecnicas', id: destino.id, depth: 0 })).id).toBe(
      destino.id,
    )
  })
  test('asignar un valor inactivo por la API dice cuál es y de qué catálogo', async () => {
    const r = await page.request.patch(`/api/obras/${obras[0]}?depth=0`, {
      data: { tecnicaCat: otroInactivo.id },
      headers: { origin: new URL(page.url()).origin },
    })
    expect(r.status()).toBe(400)
    const detalle = (await r.json()).errors?.[0]?.data?.errors?.[0]?.message
    expect(detalle).toBe(
      `«${otroInactivo.nombre}» está inactivo en el catálogo de técnicas: elige un valor activo.`,
    )
  })
})
