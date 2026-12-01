import { expect, test, type Page } from '@playwright/test'

import { URL_E2E } from '../helpers/url'

declare global {
  interface Window {
    __inbal: { copiado: string | null; compartido: unknown }
  }
}

// Portapapeles y Web Share API falsos (INBAL-297): registran lo que la página les pasa.
// Va como texto y no como función: tsx le agrega ayudantes (__name) que en la página no
// existen y el script se cortaba sin aviso.
async function simularNavegador(
  page: Page,
  opciones: { portapapeles: 'ok' | 'falla'; share?: 'ok' | 'cancela' | 'falla' },
) {
  await page.addInitScript({
    content: `(() => {
      const o = ${JSON.stringify(opciones)}
      window.__inbal = { copiado: null, compartido: null }
      const falso = {
        writeText: async (t) => {
          if (o.portapapeles === 'falla') throw new DOMException('negado', 'NotAllowedError')
          window.__inbal.copiado = t
        },
      }
      Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => falso })
      if (o.portapapeles === 'falla') document.execCommand = () => false
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: o.share
          ? async (d) => {
              window.__inbal.compartido = d
              if (o.share === 'cancela') throw new DOMException('cerrado', 'AbortError')
              if (o.share === 'falla') throw new DOMException('negado', 'NotAllowedError')
            }
          : undefined,
      })
    })()`,
  })
}

// Requiere las obras del prototipo cargadas: npm run importar:prototipo

test.describe('Obras', () => {
  test('lista las obras con conteo y paginación', async ({ page }) => {
    await page.goto('/obras')
    await expect(page.getByRole('heading', { level: 1, name: 'Obras' })).toBeVisible()
    await expect(page.getByText(/Mostrando 12 de \d+ obras/)).toBeVisible()
    await page.getByRole('link', { name: 'Página 2' }).click()
    await expect(page).toHaveURL(/pagina=2/)
  })

  test('filtra por disciplina con el buscador y limpia', async ({ page }) => {
    await page.goto('/obras')
    // Disciplina es un buscador como Técnica, no una lista de botones (INBAL-335).
    await expect(page.getByRole('button', { name: /^Fotografía \d/ })).toHaveCount(0)
    const caja = page.getByRole('combobox', { name: 'Buscar disciplina…' })
    await caja.fill('fotogr')
    await page
      .getByRole('option', { name: /^Fotografía/ })
      .first()
      .click()
    await expect(page).toHaveURL(/disciplina=Fotograf/)
    // La elegida queda como etiqueta y se puede quitar.
    // Sale en el buscador y en los filtros activos, con el mismo nombre (INBAL-346).
    const quitar = page.getByRole('button', { name: /^Quitar filtro: Fotografía/ }).first()
    await expect(quitar).toBeVisible()
    await quitar.click()
    await expect(page).not.toHaveURL(/disciplina=/)

    // Con el teclado: escribir, bajar y Enter.
    await caja.fill('pint')
    await caja.press('ArrowDown')
    await caja.press('ArrowUp')
    await caja.press('Enter')
    await expect(page).toHaveURL(/disciplina=Pintura/)
    await page.getByRole('button', { name: 'Limpiar todo' }).click()
    await expect(page).toHaveURL(/\/obras$/)
  })

  // INBAL-356: Período sale del catálogo y es un buscador como Disciplina. Sin obras ligadas
  // a un periodo (la base del prototipo no las trae) el grupo no se muestra.
  test('filtra por período con el buscador', async ({ page }) => {
    await page.goto('/obras')
    const caja = page.getByRole('combobox', { name: 'Buscar período…' })
    test.skip((await caja.count()) === 0, 'Sin obras ligadas al catálogo de Periodos')
    await caja.click()
    // La primera con obras (las que no tienen están atenuadas y no se eligen).
    const primera = page
      .getByRole('listbox')
      .locator('[role="option"]:not([aria-disabled="true"])')
      .first()
    const nombre = (await primera.locator('span').nth(1).textContent())!
    await primera.click()
    await expect(page).toHaveURL(/periodo=/)
    // Sale en el buscador y en los filtros activos (INBAL-346).
    const quitar = page.getByRole('button', { name: `Quitar filtro: ${nombre}` }).first()
    await expect(quitar).toBeVisible()
    await quitar.click()
    await expect(page).not.toHaveURL(/periodo=/)
  })

  // INBAL-340: cada faceta cuenta con los demás filtros activos.
  test('los conteos de las facetas siguen a los filtros', async ({ page }) => {
    await page.goto('/obras?museo=MAM&imagen=1')
    const total = (await page.getByText(/Mostrando \d+ de \d+ obras/).textContent())!.match(
      /de (\d+)/,
    )![1]
    // El acervo elegido cuenta lo mismo que el resultado, no su total del catálogo.
    await expect(page.getByRole('button', { name: `MAM ${total}`, exact: true })).toBeVisible()
    // Una opción sin obras con estos filtros se ve pero no se puede elegir.
    const inactivas = page.locator('aside button:disabled')
    if (await inactivas.count()) await expect(inactivas.first()).toContainText(' 0')
  })

  // INBAL-341: campos de año en vez de dos listas de mil opciones.
  test('el rango de años se escribe y al revés se intercambia', async ({ page }) => {
    await page.goto('/obras')
    await expect(page.locator('aside select')).toHaveCount(0)
    await page.getByLabel('Año desde').fill('1950')
    await page.getByLabel('Año hasta').fill('1900')
    await page.getByLabel('Año hasta').press('Enter')
    await expect(page).toHaveURL(/desde=1900&hasta=1950/)
    await expect(page.getByText('El año final era menor que el inicial')).toBeVisible()
    await expect(page.getByLabel('Año desde')).toHaveValue('1900')
    await page.getByRole('button', { name: 'Quitar filtro: 1900 – 1950' }).click()
    await expect(page).not.toHaveURL(/desde=/)
    await expect(page.getByLabel('Año desde')).toHaveValue('')
  })

  // INBAL-342: una página que no existe lleva a la última; una que no es número, a la primera.
  test('normaliza la página de la URL', async ({ page }) => {
    await page.goto('/obras?pagina=999999')
    await expect(page).toHaveURL(/\/obras(\?pagina=\d+)?$/)
    expect(page.url()).not.toContain('pagina=999999')
    await expect(page.getByText(/Mostrando [1-9]\d* de \d+ obras/)).toBeVisible()
    await page.goto('/obras?pagina=abc&orden=anio-desc')
    await expect(page).toHaveURL(/\/obras\?orden=anio-desc$/)
  })

  // INBAL-349: sin las listas de años, la página queda muy por debajo de 1,500 nodos.
  test('la página de obras no pasa de 1,500 nodos', async ({ page }) => {
    await page.goto('/obras')
    await expect(page.getByText(/Mostrando 12 de \d+ obras/)).toBeVisible()
    expect(await page.evaluate(() => document.getElementsByTagName('*').length)).toBeLessThan(1500)
  })

  test('cambia el tamaño y la forma de ver las obras', async ({ page }) => {
    await page.goto('/obras')
    const lista = page.getByRole('button', { name: 'Ver en lista' })
    await lista.click()
    await expect(lista).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: 'Ver en cuadrícula' }).click()
    const grandes = page.getByRole('button', { name: 'Obras grandes' })
    await grandes.click()
    await expect(grandes).toHaveAttribute('aria-pressed', 'true')
  })

  test('busca por texto desde el campo de la página', async ({ page }) => {
    await page.goto('/obras')
    await page.getByRole('searchbox', { name: 'Buscar en la colección' }).fill('Fridas')
    await expect(page).toHaveURL(/q=Fridas/)
    await expect(page.getByRole('link', { name: /Las dos Fridas/ })).toBeVisible()
  })

  // Pedido de la clienta (5 nov): en cualquier búsqueda salen primero las obras con imagen,
  // y dentro de cada grupo el orden elegido.
  test('las obras con imagen salen antes que las que no tienen', async ({ page }) => {
    for (const orden of ['', '&orden=anio-desc', '&orden=recientes']) {
      const conImagen: boolean[] = []
      for (let pagina = 1; pagina <= 15; pagina++) {
        await page.goto(`/obras?pagina=${pagina}${orden}`)
        // Pasado el final redirige a la última página (INBAL-342): ya se leyeron todas.
        if (pagina > 1 && !page.url().includes(`pagina=${pagina}`)) break
        const tarjetas = page.locator('main a[href^="/obras/"]:has(b)')
        const n = await tarjetas.count()
        if (!n) break
        for (let i = 0; i < n; i++)
          conImagen.push((await tarjetas.nth(i).getByText('Imagen no disponible').count()) === 0)
        if (conImagen.includes(false)) break
      }
      const primeraSin = conImagen.indexOf(false)
      expect(primeraSin, `orden ${orden || 'artista'}`).toBeGreaterThan(0)
      expect(
        conImagen.slice(primeraSin).every((x) => !x),
        `orden ${orden || 'artista'}`,
      ).toBe(true)
    }
  })

  test('abre la ficha de una obra', async ({ page }) => {
    await page.goto('/obras/13157')
    await expect(page).toHaveTitle(/Las dos Fridas/)
    await expect(page.getByRole('heading', { level: 1, name: 'Las dos Fridas' })).toBeVisible()
    await expect(page.getByText('13157', { exact: true })).toBeVisible()
  })

  // INBAL-296: pantalla completa conservando el acercamiento; se sale con el botón o Esc.
  test('abre la imagen en pantalla completa y regresa a la ficha', async ({ page }) => {
    await page.goto('/obras/13157')
    await page.getByRole('button', { name: 'Pantalla completa' }).click()
    const capa = page.getByRole('dialog', { name: /Imagen en pantalla completa/ })
    await expect(capa).toBeVisible()
    await capa.getByRole('button', { name: /para acercar/ }).click()
    await expect(capa.getByRole('button', { name: /para alejar/ })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(capa).toHaveCount(0)
    await page.getByRole('button', { name: 'Pantalla completa' }).click()
    await page.getByRole('button', { name: 'Salir de pantalla completa' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  // INBAL-297: el menú de compartir. El portapapeles y la Web Share API se simulan para
  // saber qué se copió o compartió; abrir la red real se valida a mano en dispositivos.
  test.describe('Compartir', () => {
    const ficha = (s: string) => new URL(`/obras/${s}`, URL_E2E).href

    test('Facebook y X abren su flujo con la URL y el título de la obra', async ({ page }) => {
      // Las redes no se tocan: se responde una página vacía en su lugar.
      await page
        .context()
        .route(/https:\/\/(www\.facebook\.com|x\.com)\//, (r) =>
          r.fulfill({ contentType: 'text/html', body: '<title>red</title>' }),
        )
      await page.goto('/obras/13157')
      await page.getByRole('button', { name: 'Compartir' }).click()
      const facebook = page.getByRole('link', { name: /^Facebook/ })
      await expect(facebook).toHaveAttribute(
        'href',
        `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(ficha('13157'))}`,
      )
      await expect(facebook).toHaveAttribute('target', '_blank')
      await expect(facebook).toHaveAttribute('rel', /noopener/)
      const x = new URL((await page.getByRole('link', { name: /^X/ }).getAttribute('href'))!)
      expect(x.origin + x.pathname).toBe('https://x.com/intent/post')
      expect(x.searchParams.get('url')).toBe(ficha('13157'))
      expect(x.searchParams.get('text')).toBe('Las dos Fridas')

      const [ventana] = await Promise.all([page.waitForEvent('popup'), facebook.click()])
      expect(ventana.url()).toContain(encodeURIComponent(ficha('13157')))
      expect(await ventana.evaluate(() => window.opener)).toBeNull()
      await ventana.close()
      const aviso = page.getByRole('status').filter({ hasText: 'Facebook' })
      await expect(aviso).toHaveText(/^Se abrió la opción de compartir en Facebook/)
      await expect(aviso).not.toHaveText(/publicad/i)
      await expect(page.getByRole('link', { name: /^Facebook/ })).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Compartir' })).toBeFocused()
    })

    test('X codifica los acentos del título', async ({ page }) => {
      await page.goto('/obras/14346')
      await page.getByRole('button', { name: 'Compartir' }).click()
      const href = (await page.getByRole('link', { name: /^X/ }).getAttribute('href'))!
      expect(href).toContain('text=M%C3%BAsicas%20dormidas')
      expect(new URL(href).searchParams.get('url')).toBe(ficha('14346'))
    })

    test('copiar enlace avisa solo si se copió', async ({ page }) => {
      await simularNavegador(page, { portapapeles: 'ok' })
      await page.goto('/obras/13157?q=fridas')
      await page.getByRole('button', { name: 'Compartir' }).click()
      await page.getByRole('button', { name: 'Copiar enlace', exact: true }).click()
      await expect(page.getByRole('status').filter({ hasText: 'Enlace' })).toHaveText(
        'Enlace copiado',
      )
      // La liga es la pública de la ficha, sin la búsqueda de la visita.
      expect(await page.evaluate(() => window.__inbal.copiado)).toBe(ficha('13157'))
      await expect(page.getByRole('button', { name: 'Compartir' })).toBeFocused()
    })

    test('si no se puede copiar muestra el enlace seleccionable', async ({ page }) => {
      await simularNavegador(page, { portapapeles: 'falla' })
      await page.goto('/obras/13157')
      await page.getByRole('button', { name: 'Compartir' }).click()
      await page.getByRole('button', { name: 'Copiar enlace', exact: true }).click()
      await expect(page.getByText(/^No se pudo copiar el enlace/)).toBeVisible()
      await expect(page.getByText('Enlace copiado')).toHaveCount(0)
      const campo = page.getByRole('textbox', { name: 'Enlace de la obra' })
      await expect(campo).toHaveValue(ficha('13157'))
      await expect(campo).toHaveAttribute('readonly', '')
    })

    test('en computadora Instagram copia el enlace y explica cómo pegarlo', async ({ page }) => {
      await simularNavegador(page, { portapapeles: 'ok' })
      await page.goto('/obras/14346')
      await page.getByRole('button', { name: 'Compartir' }).click()
      await expect(page.getByRole('button', { name: /otras apps/ })).toHaveCount(0)
      await page.getByRole('button', { name: 'Instagram (copiar enlace)' }).click()
      await expect(page.getByText(/^Enlace copiado\. Instagram no permite/)).toBeVisible()
      expect(await page.evaluate(() => window.__inbal.copiado)).toBe(ficha('14346'))
    })

    test('Instagram sin portapapeles deja el enlace a la vista', async ({ page }) => {
      await simularNavegador(page, { portapapeles: 'falla' })
      await page.goto('/obras/14346')
      await page.getByRole('button', { name: 'Compartir' }).click()
      await page.getByRole('button', { name: 'Instagram (copiar enlace)' }).click()
      await expect(page.getByText(/^Instagram no permite compartir enlaces/)).toBeVisible()
      await expect(page.getByRole('textbox', { name: 'Enlace de la obra' })).toHaveValue(
        ficha('14346'),
      )
    })

    test('cada ficha tiene su vista previa: título, URL e imagen propios', async ({ page }) => {
      const meta = async (s: string) => {
        await page.goto(`/obras/${s}`)
        const m = (sel: string) => page.locator(`meta[${sel}]`).first().getAttribute('content')
        return {
          url: await m('property="og:url"'),
          titulo: await m('property="og:title"'),
          imagen: await m('property="og:image"'),
          tarjeta: await m('name="twitter:card"'),
          canonica: await page.locator('link[rel="canonical"]').getAttribute('href'),
        }
      }
      const a = await meta('13157')
      const b = await meta('14346')
      expect(a).toMatchObject({
        url: ficha('13157'),
        canonica: ficha('13157'),
        titulo: 'Las dos Fridas',
        tarjeta: 'summary_large_image',
      })
      expect(b).toMatchObject({ url: ficha('14346'), titulo: 'Músicas dormidas' })
      expect(a.imagen).toMatch(/^https?:\/\//)
      expect(a.imagen).not.toBe(b.imagen)
      expect(a.url).not.toContain('/admin')
    })

    test('una obra sin imagen no anuncia imagen al compartir', async ({ page }) => {
      await page.goto('/obras/13061')
      await expect(page.locator('meta[property="og:image"]')).toHaveCount(0)
      await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary')
      await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
        'content',
        ficha('13061'),
      )
    })

    test.describe('en celular', () => {
      test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

      test('abre el menú del sistema con el título y la URL', async ({ page }) => {
        await simularNavegador(page, { portapapeles: 'ok', share: 'ok' })
        await page.goto('/obras/13157')
        await page.getByRole('button', { name: 'Compartir' }).click()
        await expect(page.getByRole('button', { name: /^Instagram/ })).toHaveCount(0)
        await page
          .getByRole('button', { name: 'Compartir en otras apps (Instagram, WhatsApp…)' })
          .click()
        await expect(page.getByText(/^Se abrió la opción de compartir\./)).toBeVisible()
        expect(await page.evaluate(() => window.__inbal.compartido)).toEqual({
          title: 'Las dos Fridas',
          url: ficha('13157'),
        })
      })

      test('cancelar el menú del sistema no se muestra como éxito', async ({ page }) => {
        await simularNavegador(page, { portapapeles: 'ok', share: 'cancela' })
        await page.goto('/obras/13157')
        await page.getByRole('button', { name: 'Compartir' }).click()
        await page.getByRole('button', { name: /otras apps/ }).click()
        await expect(page.getByText('Se canceló. No se compartió nada.')).toBeVisible()
        await expect(page.getByText(/Se abrió la opción/)).toHaveCount(0)
      })

      test('si el menú del sistema falla ofrece el enlace', async ({ page }) => {
        await simularNavegador(page, { portapapeles: 'ok', share: 'falla' })
        await page.goto('/obras/13157')
        await page.getByRole('button', { name: 'Compartir' }).click()
        await page.getByRole('button', { name: /otras apps/ }).click()
        await expect(page.getByText(/^No se pudo abrir el menú/)).toBeVisible()
        await expect(page.getByRole('textbox', { name: 'Enlace de la obra' })).toHaveValue(
          ficha('13157'),
        )
      })
    })
  })

  // INBAL-298: la ficha se descarga como PDF directo, no solo para imprimir.
  test('descarga la ficha en PDF', async ({ page }) => {
    await page.goto('/obras/13157')
    const [descarga] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: 'Descargar ficha (PDF)' }).click(),
    ])
    expect(descarga.suggestedFilename()).toBe('ficha-13157.pdf')
    const r = await page.request.get('/obras/13157/pdf')
    expect(r.headers()['content-type']).toBe('application/pdf')
    expect((await r.body()).subarray(0, 5).toString()).toBe('%PDF-')
    expect((await page.request.get('/obras/no-existe/pdf')).status()).toBe(404)
  })

  // INBAL-302: flechas para recorrer las relacionadas; la anterior empieza desactivada.
  test('recorre las obras relacionadas con las flechas', async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 900 })
    await page.goto('/obras/13157')
    const siguiente = page.getByRole('button', { name: 'Ver obras relacionadas siguientes' })
    const anterior = page.getByRole('button', { name: 'Ver obras relacionadas anteriores' })
    await expect(anterior).toBeDisabled()
    await siguiente.click()
    await expect(anterior).toBeEnabled()
  })

  test('el índice de artistas lleva a las obras del artista', async ({ page }) => {
    await page.goto('/artistas')
    await expect(page.getByRole('heading', { level: 1, name: 'Artistas' })).toBeVisible()
    const primero = page.locator('section li a').first()
    const nombre = (await primero.textContent())?.replace(/\d+$/, '').trim() ?? ''
    await primero.click()
    await expect(page).toHaveURL(/\/obras\?artista=/)
    await expect(page.getByRole('heading', { level: 1, name: 'Obras' })).toBeVisible()
    expect(nombre.length).toBeGreaterThan(0)
  })

  test('la vista previa del panel pide iniciar sesión', async ({ page }) => {
    await page.goto('/vista-previa?sigropam=13157')
    await expect(page).toHaveURL(/\/admin\/login/)
  })

  test('una obra inexistente da 404', async ({ page }) => {
    const r = await page.goto('/obras/no-existe')
    expect(r?.status()).toBe(404)
    await expect(page.getByRole('heading', { name: 'No encontramos esta página' })).toBeVisible()
  })
})

// INBAL-321: "Volver a Obras" regresa al mismo listado (búsqueda, filtros, orden, página
// y altura); la ficha sigue saliendo de la caché con /obras y el cambio ocurre en el navegador.
test.describe('Volver a Obras desde la ficha', () => {
  const volver = (page: import('@playwright/test').Page) =>
    page.getByRole('link', { name: '← Volver a Obras' })
  const buscador = (page: import('@playwright/test').Page) =>
    page.getByRole('searchbox', { name: 'Buscar en la colección' })
  const migas = (page: import('@playwright/test').Page) =>
    page.locator('[class*="migas"]').getByRole('link', { name: 'Obras', exact: true })

  test('Frida en el MAM conserva los tres resultados al regresar', async ({ page }) => {
    await page.goto('/obras?q=Frida&museo=MAM')
    await expect(page.getByText('Mostrando 3 de 3 obras')).toBeVisible()
    await page.locator('a[href="/obras/13154"]').first().click()
    await expect(page.getByRole('heading', { level: 1, name: 'Los cocos' })).toBeVisible()
    await expect(volver(page)).toHaveAttribute('href', '/obras?q=Frida&museo=MAM')
    await volver(page).click()
    await expect(page).toHaveURL(/\/obras\?q=Frida&museo=MAM$/)
    await expect(page.getByText('Mostrando 3 de 3 obras')).toBeVisible()
    await expect(buscador(page)).toHaveValue('Frida')
  })

  test('conserva el orden, la página y la altura del listado', async ({ page }) => {
    await page.goto('/obras?orden=anio-desc&pagina=2')
    const tarjeta = page
      .locator('a[href^="/obras/"]')
      .filter({ has: page.locator('img') })
      .nth(8)
    await tarjeta.scrollIntoViewIfNeeded()
    await page.waitForTimeout(300)
    const altura = await page.evaluate(() => window.scrollY)
    expect(altura).toBeGreaterThan(200)
    await tarjeta.click()
    await expect(page).toHaveURL(/\/obras\/\d+$/)
    await volver(page).click()
    await expect(page).toHaveURL(/\/obras\?orden=anio-desc&pagina=2$/)
    await expect(page.getByRole('link', { name: 'Página 2' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(altura - 60)
    expect(await page.evaluate(() => window.scrollY)).toBeLessThan(altura + 60)
  })

  test('el botón Atrás del navegador también regresa al listado', async ({ page }) => {
    await page.goto('/obras?q=Frida&museo=MAM')
    await expect(page.getByText('Mostrando 3 de 3 obras')).toBeVisible()
    await page.locator('a[href="/obras/13154"]').first().click()
    await expect(page.getByRole('heading', { level: 1, name: 'Los cocos' })).toBeVisible()
    await page.goBack()
    await expect(page).toHaveURL(/\/obras\?q=Frida&museo=MAM$/)
    await expect(page.getByText('Mostrando 3 de 3 obras')).toBeVisible()
    await expect(buscador(page)).toHaveValue('Frida')
  })

  test('las migas "Obras" también regresan al listado; el menú principal no', async ({ page }) => {
    await page.goto('/obras?q=Frida&museo=MAM')
    await expect(page.getByText('Mostrando 3 de 3 obras')).toBeVisible()
    await page.locator('a[href="/obras/13154"]').first().click()
    await expect(page.getByRole('heading', { level: 1, name: 'Los cocos' })).toBeVisible()
    await expect(migas(page)).toHaveAttribute('href', '/obras?q=Frida&museo=MAM')
    // El "Obras" del encabezado del sitio sigue llevando a la galería general.
    await expect(
      page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: /^obras$/i }),
    ).toHaveAttribute('href', '/obras')
    await migas(page).click()
    await expect(page).toHaveURL(/\/obras\?q=Frida&museo=MAM$/)
    await expect(page.getByText('Mostrando 3 de 3 obras')).toBeVisible()
    await expect(buscador(page)).toHaveValue('Frida')
  })

  test('una entrada directa a la ficha lleva a la galería general', async ({ page, request }) => {
    // La ficha que sirve el servidor (y la caché) apunta siempre a /obras.
    const html = await (await request.get('/obras/13154')).text()
    expect(html).toMatch(/href="\/obras"[^>]*>← Volver a Obras/)
    expect(html).toMatch(/>Inicio<\/a>\s*›\s*<a[^>]*href="\/obras"[^>]*>Obras<\/a>/)
    await page.goto('/obras/13154')
    await expect(volver(page)).toHaveAttribute('href', '/obras')
    await expect(migas(page)).toHaveAttribute('href', '/obras')
    await volver(page).click()
    await expect(page).toHaveURL(/\/obras$/)
    await expect(page.getByText(/Mostrando 12 de \d+ obras/)).toBeVisible()
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
  })
})
