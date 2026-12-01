import { expect, test, type Page } from '@playwright/test'
import { randomBytes } from 'crypto'
import { readFileSync } from 'fs'
import path from 'path'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'
import { URL_E2E } from '../helpers/url'

// Un editor de acervo (MAM) edita obras de su acervo pero no ve usuarios ni puede borrar.
const editor = {
  email: `e2e-editor-${randomBytes(4).toString('hex')}@coleccion-inbal.test`,
  password: randomBytes(16).toString('hex'),
}

test.describe('Roles del panel', () => {
  test.describe.configure({ mode: 'serial' })
  let page: Page

  test.beforeAll(async ({ browser }) => {
    // En una base vacía el primer usuario se vuelve administrador (Users.ts): primero
    // un admin para que el editor de la prueba siga siendo editor.
    await seedTestUser()
    const payload = await getPayload({ config })
    await payload.create({
      collection: 'users',
      data: { ...editor, rol: 'editor', acervo: 'MAM' },
      overrideAccess: true,
    })
    // page.request no es un navegador: sin Origin, la protección CSRF de Payload
    // ignora la cookie de sesión. El panel real sí lo manda.
    const contexto = await browser.newContext({ extraHTTPHeaders: { origin: URL_E2E } })
    page = await contexto.newPage()
    await login({ page, user: editor })
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    await payload.delete({
      collection: 'users',
      where: { email: { equals: editor.email } },
      overrideAccess: true,
    })
    await cleanupTestUser()
  })

  test('el editor no ve la sección de usuarios', async () => {
    await page.goto('/admin')
    await expect(page.getByRole('link', { name: 'Obras' }).first()).toBeVisible()
    await expect(page.locator('.inbal-menu').getByRole('link', { name: 'Usuarios' })).toHaveCount(0)
    const r = await page.request.get('/api/users?limit=10')
    const { docs } = await r.json()
    expect(docs.map((d: { email: string }) => d.email)).toEqual([editor.email])
  })

  test('el editor puede editar una obra pero no borrarla', async () => {
    const lista = await (
      await page.request.get('/api/obras?limit=1&depth=0&where[museo][equals]=MAM')
    ).json()
    const obra = lista.docs[0]
    const editar = await page.request.patch(`/api/obras/${obra.id}`, {
      data: { tecnica: obra.tecnica },
    })
    expect(editar.ok()).toBe(true)
    const borrar = await page.request.delete(`/api/obras/${obra.id}`)
    expect(borrar.status()).toBe(403)
  })

  test('el editor ve quién editó una obra aunque no pueda leer usuarios', async () => {
    const payload = await getPayload({ config })
    const { docs } = await payload.find({
      collection: 'users',
      where: { email: { equals: testUser.email } },
      limit: 1,
      overrideAccess: true,
    })
    const obra = await payload.create({
      collection: 'obras',
      data: { sigropam: '999202', titulo: 'Historial', autor: 'Prueba', fechaTexto: 'S/F', tecnica: 'Óleo', disciplina: 'Pintura', museo: 'MAM' },
      user: docs[0],
    })
    try {
      const r = await page.request.get(`/api/obras/${obra.id}/historial`)
      const texto = await r.text()
      expect(JSON.parse(texto).cambios[0].quien).toBe(testUser.email.split('@')[0])
      expect(texto).not.toContain(testUser.email)
    } finally {
      await payload.delete({ collection: 'obras', id: obra.id, overrideAccess: true })
    }
  })

  test('publicar pasa por revisión: el editor envía, se aprueba y después se publica', async ({
    browser,
  }) => {
    const payload = await getPayload({ config })
    const crear = await page.request.post('/api/obras', {
      data: {
        sigropam: '999204',
        titulo: 'En revisión',
        autor: 'Prueba',
        fechaTexto: 'S/F',
        tecnica: 'Óleo',
        disciplina: 'Pintura',
        museo: 'MAM',
        // Con derechos por confirmar no se publica (INBAL-314); restringida sí, sin imagen.
        derechos: 'restringida',
      },
    })
    const { doc } = await crear.json()
    const revision = (p: Page, accion: string, motivo?: string) =>
      p.request.post(`/api/obras/${doc.id}/revision`, { data: { accion, motivo } })
    const obra = () => payload.findByID({ collection: 'obras', id: doc.id, depth: 0 })
    const contexto = await browser.newContext({ extraHTTPHeaders: { origin: URL_E2E } })
    const admin = await contexto.newPage()
    try {
      await login({ page: admin, user: testUser })

      // Sin atajos: ni publicar directo ni escribir el estado por la API.
      const directo = await page.request.patch(`/api/obras/${doc.id}`, {
        data: { publicada: true },
      })
      expect(directo.ok()).toBe(false)
      await page.request.patch(`/api/obras/${doc.id}`, { data: { revision: 'aprobada' } })
      expect((await obra()).revision).toBeFalsy()
      expect((await revision(page, 'aprobar')).status()).toBe(403)

      expect((await revision(page, 'enviar')).ok()).toBe(true)
      expect((await revision(page, 'aprobar')).status()).toBe(403)
      expect((await revision(admin, 'rechazar')).status()).toBe(400)
      expect((await revision(admin, 'rechazar', 'Falta la técnica')).ok()).toBe(true)
      expect((await obra()).publicada).toBe(false)

      await page.goto(`/admin/collections/obras/${doc.id}`)
      await expect(page.getByText('Devuelta: Falta la técnica')).toBeVisible()
      await page.getByRole('button', { name: 'Enviar a revisión' }).click()
      await expect(page.getByText('En revisión. El responsable de su acervo')).toBeVisible()

      await expect(page.getByRole('link', { name: /En aprobación/ })).toBeVisible()
      await admin.goto('/admin/collections/media')
      await admin.getByRole('link', { name: /Por aprobar/ }).click()
      await expect(admin).toHaveURL(/estado=en-revision/)
      await expect(admin.getByRole('heading', { name: 'Por aprobar' })).toBeVisible()
      await expect(admin.locator('.inbal-tarjeta__revision').first()).toBeVisible()
      // El menú marca dónde estás, y el filtro no se queda pegado al volver a Obras.
      const menu = admin.locator('.inbal-menu')
      await expect(menu.getByRole('link', { name: /Por aprobar/ })).toHaveAttribute(
        'aria-current',
        'page',
      )
      await expect(menu.getByRole('link', { name: 'Obras', exact: true })).not.toHaveAttribute(
        'aria-current',
        'page',
      )
      await menu.getByRole('link', { name: 'Obras', exact: true }).click()
      await expect(admin.getByRole('heading', { name: 'Obras', exact: true })).toBeVisible()
      await expect(menu.getByRole('link', { name: 'Obras', exact: true })).toHaveAttribute(
        'aria-current',
        'page',
      )
      await admin.goto('/admin/collections/obras')
      await expect(admin.getByRole('heading', { name: 'Obras', exact: true })).toBeVisible()

      await admin.goto(`/admin/collections/obras/${doc.id}`)
      // Aprobar la ficha no la publica: eso lo hace después contenidos.
      await admin.getByRole('button', { name: 'Aprobar ficha' }).click()
      await expect.poll(async () => (await obra()).revision).toBe('aprobada')
      expect((await obra()).publicada).toBe(false)
      const publicar = await admin.request.patch(`/api/obras/${doc.id}`, {
        data: { publicada: true },
      })
      expect(publicar.ok()).toBe(true)

      const { cambios } = await (await page.request.get(`/api/obras/${doc.id}/historial`)).json()
      const nombreAdmin = testUser.email.split('@')[0]
      expect(cambios[0]).toMatchObject({ accion: 'Publicó', quien: nombreAdmin })
      expect(cambios[1]).toMatchObject({ accion: 'Aprobó', quien: nombreAdmin })
      expect(cambios[2]).toMatchObject({ accion: 'Envió a revisión' })
      expect(cambios[3]).toMatchObject({ accion: 'Rechazó', motivo: 'Falta la técnica' })

      // Ocultar también es de contenidos: el editor ya no lo hace.
      const ocultar = await page.request.patch(`/api/obras/${doc.id}`, {
        data: { publicada: false },
      })
      expect(ocultar.ok()).toBe(false)
    } finally {
      await contexto.close()
      await payload.delete({ collection: 'obras', id: doc.id, overrideAccess: true })
    }
  })

  test('lo que edita un editor en una obra publicada no sale hasta que se aprueba', async ({
    browser,
  }) => {
    // Recorre dos sesiones, un rechazo y una aprobación.
    test.setTimeout(90_000)
    const payload = await getPayload({ config })
    const obra = await payload.create({
      collection: 'obras',
      data: {
        sigropam: '999210',
        titulo: 'Título original',
        autor: 'Prueba',
        fechaTexto: 'S/F',
        tecnica: 'Acuarela',
        disciplina: 'Pintura',
        museo: 'MAM',
        publicada: true,
      },
    })
    // Sin usuario, como lee el sitio.
    const publicado = () => payload.findByID({ collection: 'obras', id: obra.id, depth: 0 })
    const contexto = await browser.newContext({ extraHTTPHeaders: { origin: URL_E2E } })
    const admin = await contexto.newPage()
    const editar = async (texto: string) => {
      await page.goto(`/admin/collections/obras/${obra.id}`)
      await page.locator('#field-titulo').fill(texto)
      await page.getByRole('button', { name: 'Guardar' }).first().click()
    }
    try {
      await login({ page: admin, user: testUser })

      // Guardar sin diferencias no molesta al administrador.
      await page.goto(`/admin/collections/obras/${obra.id}`)
      const titulo = page.locator('#field-titulo')
      await titulo.fill('Otro')
      await titulo.fill('Título original')
      await page.getByRole('button', { name: 'Guardar' }).first().click()
      await page.waitForTimeout(1000)
      expect((await publicado()).revision).toBeFalsy()

      await editar('Título rechazado')
      // Un solo aviso: el de "se actualizó" haría creer que ya salió al sitio.
      const avisos = page.locator('[data-sonner-toast]:visible')
      await expect(avisos.first()).toContainText('esperan la aprobación')
      await expect(avisos).toHaveCount(1)
      // Sin recargar: el menú se entera del guardado.
      await expect(page.getByRole('link', { name: /En aprobación/ })).toBeVisible()
      await expect(page.locator('.inbal-decision')).toContainText('esperan aprobación')
      await expect.poll(async () => (await publicado()).revision).toBe('enviada')
      expect((await publicado()).titulo).toBe('Título original')
      expect((await publicado()).busqueda).not.toContain('rechazado')
      // Un guardado parcial no se lleva lo que ya estaba propuesto.
      await page.request.patch(`/api/obras/${obra.id}`, { data: { autor: 'Prueba' } })
      await page.request.patch(`/api/obras/${obra.id}`, { data: { tecnica: 'Óleo' } })
      const espera = await publicado()
      expect(espera.revision).toBe('enviada')
      expect(espera.propuesta).toMatchObject({
        cambios: { titulo: 'Título rechazado', tecnica: 'Óleo' },
      })
      // Regresar la técnica a la publicada la saca de la propuesta.
      await page.request.patch(`/api/obras/${obra.id}`, { data: { tecnica: 'Acuarela' } })
      const ficha = await page.request.get('/obras/999210')
      expect(await ficha.text()).not.toContain('Título rechazado')
      // El editor sigue viendo lo suyo al volver a la obra.
      await page.goto(`/admin/collections/obras/${obra.id}`)
      await expect(page.locator('#field-titulo')).toHaveValue('Título rechazado')
      await expect(page.getByText('Tus cambios esperan aprobación')).toBeVisible()
      await expect(page.locator('p.inbal-revision')).toContainText('no saldrán hasta que se aprueben')

      await admin.goto('/admin/collections/media')
      await expect(admin.locator('.inbal-menu__aviso')).toBeVisible()
      await admin.goto(`/admin/collections/obras/${obra.id}`)
      await expect(admin.locator('#field-titulo')).toHaveValue('Título original')
      const decision = admin.locator('.inbal-propuesta')
      await expect(decision.locator('ins')).toHaveText('Título rechazado')
      await expect(decision.locator('del')).toHaveText('Título original')
      await expect(decision).toContainText('Propuestos por')
      await admin.getByRole('button', { name: 'Devolver', exact: true }).click()
      await admin.locator('#inbal-motivo').fill('Título incorrecto')
      await admin.getByRole('button', { name: 'Devolver con observaciones' }).click()
      await expect.poll(async () => (await publicado()).revision).toBe('rechazada')
      expect((await publicado()).titulo).toBe('Título original')
      expect((await publicado()).propuesta).toBeFalsy()
      await page.goto(`/admin/collections/obras/${obra.id}`)
      await expect(page.locator('p.inbal-revision')).toContainText('Título incorrecto')

      await editar('Título aprobado')
      await expect.poll(async () => (await publicado()).revision).toBe('enviada')
      await admin.goto(`/admin/collections/obras/${obra.id}`)
      await admin.getByRole('button', { name: 'Aprobar cambios' }).click()
      await expect.poll(async () => (await publicado()).titulo).toBe('Título aprobado')
      expect((await publicado()).revision).toBe('aprobada')
      expect((await publicado()).publicada).toBe(true)

      // La bitácora conserva quién pidió y quién decidió; el editor no la puede leer.
      const { docs: registros } = await payload.find({
        collection: 'bitacora',
        where: { sigropam: { equals: '999210' } },
        sort: 'createdAt',
      })
      const decididos = registros.filter((r) => r.accion === 'envio')
      expect(decididos.map((r) => r.estado)).toEqual(['rechazada', 'aprobada'])
      expect(decididos[0]).toMatchObject({
        motivo: 'Título incorrecto',
        resumen: 'Título: Título original → Título rechazado',
        decidioNombre: testUser.email,
      })
      expect((await page.request.get('/api/bitacora')).status()).toBe(403)
    } finally {
      await contexto.close()
      await payload.delete({ collection: 'obras', id: obra.id, overrideAccess: true })
      await payload.db.deleteMany({
        collection: 'bitacora',
        where: { sigropam: { equals: '999210' } },
      })
    }
  })

  test('ocultar una obra con cambios del editor no se apropia de ellos (INBAL-322)', async ({
    browser,
  }) => {
    test.setTimeout(90_000)
    const payload = await getPayload({ config })
    const obra = await payload.create({
      collection: 'obras',
      data: {
        sigropam: '999226',
        titulo: 'Título aprobado',
        autor: 'Prueba',
        fechaTexto: 'S/F',
        tecnica: 'Acuarela',
        disciplina: 'Pintura',
        museo: 'MAM',
        derechos: 'restringida',
        publicada: true,
        revision: 'aprobada',
      },
    })
    const guardada = () => payload.findByID({ collection: 'obras', id: obra.id, depth: 0 })
    const contexto = await browser.newContext({ extraHTTPHeaders: { origin: URL_E2E } })
    const admin = await contexto.newPage()
    const nombreEditor = editor.email.split('@')[0]
    const nombreAdmin = testUser.email.split('@')[0]
    try {
      // El editor propone un título; el sitio sigue con el aprobado.
      const editar = await page.request.patch(`/api/obras/${obra.id}`, {
        data: { titulo: 'Título del editor' },
      })
      expect(editar.ok()).toBe(true)
      expect((await guardada()).revision).toBe('enviada')

      // El superadministrador solo desmarca "Publicada en el sitio" y guarda.
      await login({ page: admin, user: testUser })
      await admin.goto(`/admin/collections/obras/${obra.id}`)
      await admin.locator('#field-publicada').uncheck()
      await admin.getByRole('button', { name: 'Guardar' }).first().click()
      await expect.poll(async () => (await guardada()).publicada).toBe(false)
      expect((await guardada()).titulo).toBe('Título aprobado')

      // La propuesta sigue siendo del editor y el superadministrador puede decidir.
      await admin.reload()
      const decision = admin.locator('.inbal-propuesta')
      await expect(decision).toContainText(`Propuestos por ${nombreEditor} (propuso cambios)`)
      await expect(decision).not.toContainText(nombreAdmin)
      await expect(decision).not.toContainText('Tú ')
      await expect(decision.locator('ins')).toHaveText('Título del editor')
      // El historial lo separa: el superadministrador ocultó, el editor envió.
      const historial = admin.locator('.inbal-usos', { hasText: 'Últimos cambios' })
      await expect(historial.locator('li').first()).toContainText('Ocultó')
      await expect(historial.locator('li').first()).toContainText(nombreAdmin)
      await expect(historial.locator('li').nth(1)).toContainText('Envió a revisión')
      await expect(historial.locator('li').nth(1)).toContainText(nombreEditor)

      // El editor no la aprueba; el superadministrador sí.
      const propia = await page.request.post(`/api/obras/${obra.id}/revision`, {
        data: { accion: 'aprobar' },
      })
      expect(propia.status()).toBe(403)
      await admin.getByRole('button', { name: 'Aprobar ficha' }).click()
      await expect.poll(async () => (await guardada()).revision).toBe('aprobada')
      expect((await guardada()).titulo).toBe('Título del editor')

      // La bitácora: el envío del editor, decidido por el superadministrador, y el
      // ocultamiento a nombre del superadministrador.
      const { docs } = await payload.find({
        collection: 'bitacora',
        where: { sigropam: { equals: '999226' } },
        sort: 'createdAt',
        depth: 0,
      })
      expect(docs.map((d) => d.accion)).toEqual(['envio', 'oculto'])
      expect(docs[0]).toMatchObject({ estado: 'aprobada', decidioNombre: testUser.email })
      expect(docs[1].usuarioNombre).toBe(testUser.email)
    } finally {
      await contexto.close()
      await payload.delete({ collection: 'obras', id: obra.id, overrideAccess: true })
      await payload.db.deleteMany({
        collection: 'bitacora',
        where: { sigropam: { equals: '999226' } },
      })
    }
  })

  test('el responsable que creó la ficha ve por qué no puede aprobarla (INBAL-322)', async ({
    browser,
  }) => {
    test.setTimeout(90_000)
    const payload = await getPayload({ config })
    const responsable = {
      email: `e2e-resp-${randomBytes(4).toString('hex')}@coleccion-inbal.test`,
      password: randomBytes(16).toString('hex'),
    }
    const cuenta = await payload.create({
      collection: 'users',
      data: { ...responsable, rol: 'responsable', acervo: 'MAM' },
      overrideAccess: true,
    })
    const obra = await payload.create({
      collection: 'obras',
      data: {
        sigropam: '999227',
        titulo: 'Creada por el responsable',
        autor: 'Prueba',
        fechaTexto: 'S/F',
        tecnica: 'Óleo',
        disciplina: 'Pintura',
        museo: 'MAM',
      },
      user: cuenta,
      overrideAccess: false,
    })
    const contexto = await browser.newContext({ extraHTTPHeaders: { origin: URL_E2E } })
    const otra = await contexto.newPage()
    try {
      // El editor la modifica y la envía a revisión.
      expect(
        (await page.request.patch(`/api/obras/${obra.id}`, { data: { tecnica: 'Temple' } })).ok(),
      ).toBe(true)
      expect(
        (await page.request.post(`/api/obras/${obra.id}/revision`, { data: { accion: 'enviar' } }))
          .ok(),
      ).toBe(true)

      await login({ page: otra, user: responsable })
      await otra.goto(`/admin/collections/obras/${obra.id}`)
      const decision = otra.locator('.inbal-propuesta')
      const nombreEditor = editor.email.split('@')[0]
      const nombreResp = responsable.email.split('@')[0]
      await expect(decision).toContainText(
        `Preparada por ${nombreResp} (creó la ficha) y ${nombreEditor} (la modificó y la envió a revisión)`,
      )
      await expect(decision).toContainText('Tú creaste esta ficha.')
      await expect(decision).toContainText('Mientras la ficha no se apruebe por primera vez')
      await expect(otra.getByRole('button', { name: 'Aprobar ficha' })).toHaveCount(0)
    } finally {
      await contexto.close()
      await payload.delete({ collection: 'obras', id: obra.id, overrideAccess: true })
      await payload.db.deleteMany({ collection: 'bitacora', where: { sigropam: { equals: '999227' } } })
      await payload.delete({ collection: 'users', id: cuenta.id, overrideAccess: true })
    }
  })

  test('una imagen propuesta se ve al decidir y no sale hasta aprobarla', async ({ browser }) => {
    test.setTimeout(90_000)
    const payload = await getPayload({ config })
    // Nombre distinto en cada corrida: el nombre del archivo es único en Media.
    const subir = (alt: string) => {
      const data = readFileSync(path.resolve('tests/fixtures/PRUEBA_999001.png'))
      const name = `prueba-${randomBytes(4).toString('hex')}.png`
      return payload.create({
        collection: 'media',
        data: { alt },
        file: { data, mimetype: 'image/png', name, size: data.length },
      })
    }
    const publicada = await subir('Imagen publicada')
    const propuesta = await subir('Imagen propuesta')
    const obra = await payload.create({
      collection: 'obras',
      data: {
        sigropam: '999219',
        titulo: 'Con imagen',
        autor: 'Prueba',
        fechaTexto: 'S/F',
        tecnica: 'Óleo',
        disciplina: 'Pintura',
        museo: 'MAM',
        // Con derechos validados: "por confirmar" no muestra imagen (INBAL-336).
        derechos: 'autorizada',
        publicada: true,
        imagen: publicada.id,
      },
    })
    const leer = () => payload.findByID({ collection: 'obras', id: obra.id, depth: 0 })
    const contexto = await browser.newContext({ extraHTTPHeaders: { origin: URL_E2E } })
    const admin = await contexto.newPage()
    try {
      await login({ page: admin, user: testUser })
      const r = await page.request.patch(`/api/obras/${obra.id}`, {
        data: { imagen: propuesta.id },
      })
      expect(r.ok()).toBe(true)
      expect((await leer()).imagen).toBe(publicada.id)

      // La galería del editor conserva una miniatura; su ficha, lo que propuso.
      const galeria = await (await page.request.get(`/api/obras/${obra.id}?depth=1`)).json()
      expect(galeria.imagen.id).toBe(publicada.id)
      const ficha = await (await page.request.get(`/api/obras/${obra.id}?depth=0`)).json()
      expect(ficha.imagen).toBe(propuesta.id)

      await admin.goto(`/admin/collections/obras/${obra.id}`)
      await expect(admin.locator('.inbal-propuesta__miniatura')).toHaveCount(2)
      await admin.getByRole('button', { name: 'Aprobar cambios' }).click()
      await expect.poll(async () => (await leer()).imagen).toBe(propuesta.id)
      const nueva = await payload.findByID({ collection: 'media', id: propuesta.id })
      expect(nueva.privada).toBeFalsy()
    } finally {
      await contexto.close()
      await payload.delete({ collection: 'obras', id: obra.id, overrideAccess: true })
      await payload.db.deleteMany({
        collection: 'bitacora',
        where: { sigropam: { equals: '999219' } },
      })
      for (const m of [publicada, propuesta]) {
        await payload.delete({ collection: 'media', id: m.id, overrideAccess: true })
      }
    }
  })

  test('el editor no reemplaza el archivo de una imagen ya publicada (INBAL-291)', async () => {
    const payload = await getPayload({ config })
    const png = readFileSync(path.resolve('tests/fixtures/PRUEBA_999001.png'))
    const nombre = () => `prueba-${randomBytes(4).toString('hex')}.png`
    const imagen = await payload.create({
      collection: 'media',
      data: { alt: 'Imagen publicada 291' },
      file: { data: png, mimetype: 'image/png', name: nombre(), size: png.length },
    })
    const obra = await payload.create({
      collection: 'obras',
      data: {
        sigropam: '999291',
        titulo: 'Imagen publicada',
        autor: 'Prueba',
        fechaTexto: 'S/F',
        tecnica: 'Óleo',
        disciplina: 'Pintura',
        museo: 'MAM',
        derechos: 'libre',
        publicada: true,
        imagen: imagen.id,
      },
    })
    try {
      const r = await page.request.patch(`/api/media/${imagen.id}`, {
        multipart: {
          file: { name: nombre(), mimeType: 'image/png', buffer: png },
          _payload: JSON.stringify({}),
        },
      })
      expect(r.status()).toBe(400)
      // El aviso llega en español también en el build de producción.
      expect(await r.text()).toContain('obra publicada')
      const igual = await payload.findByID({ collection: 'media', id: imagen.id })
      expect(igual.filename).toBe(imagen.filename)
      // El texto alternativo sí lo corrige.
      const alt = await page.request.patch(`/api/media/${imagen.id}`, {
        data: { alt: 'Imagen publicada 291, corregida' },
      })
      expect(alt.ok()).toBe(true)
    } finally {
      await payload.delete({ collection: 'obras', id: obra.id, overrideAccess: true })
      await payload.db.deleteMany({
        collection: 'bitacora',
        where: { sigropam: { equals: '999291' } },
      })
      await payload.delete({ collection: 'media', id: imagen.id, overrideAccess: true })
    }
  })

  test('el editor solo trabaja obras e imágenes', async () => {
    await page.goto('/admin')
    const menu = page.locator('.inbal-menu')
    await expect(menu.getByRole('link', { name: 'Imágenes' })).toBeVisible()
    for (const seccion of ['Página de inicio', 'Textos del sitio', 'Acervos', 'Curadurías', 'Audios']) {
      await expect(menu.getByRole('link', { name: seccion })).toHaveCount(0)
    }
    expect((await page.request.post('/api/globals/inicio', { data: {} })).status()).toBe(403)
    expect((await page.request.post('/api/globals/sitio', { data: {} })).status()).toBe(403)
    const { docs } = await (await page.request.get('/api/acervos?limit=1&depth=0')).json()
    expect((await page.request.patch(`/api/acervos/${docs[0].id}`, { data: {} })).status()).toBe(403)
    expect((await page.request.post('/api/curadurias', { data: {} })).status()).toBe(403)
  })

  test('con su acervo asignado solo ve y edita las obras de ese acervo', async () => {
    test.setTimeout(60_000)
    const payload = await getPayload({ config })
    const { docs: yo } = await payload.find({
      collection: 'users',
      where: { email: { equals: editor.email } },
      limit: 1,
    })
    const obra = (sigropam: string, museo: 'MAM' | 'MUNAL') =>
      payload.create({
        collection: 'obras',
        data: { sigropam, titulo: `Obra ${museo}`, autor: 'Prueba', fechaTexto: 'S/F', tecnica: 'Óleo', disciplina: 'Pintura', museo, publicada: false },
      })
    const suya = await obra('999222', 'MAM')
    const ajena = await obra('999223', 'MUNAL')
    // Nadie se asigna el acervo a sí mismo.
    await page.request.patch(`/api/users/${yo[0].id}`, { data: { acervo: 'MUNAL' } })
    expect((await payload.findByID({ collection: 'users', id: yo[0].id })).acervo).toBe('MAM')
    try {
      const editar = (id: number, data: object) => page.request.patch(`/api/obras/${id}`, { data })
      expect((await editar(suya.id, { titulo: 'Editada' })).ok()).toBe(true)
      expect((await editar(ajena.id, { titulo: 'Ajena' })).ok()).toBe(false)
      expect((await payload.findByID({ collection: 'obras', id: ajena.id })).titulo).toBe('Obra MUNAL')
      expect((await editar(suya.id, { museo: 'MUNAL' })).ok()).toBe(false)
      const crear = await page.request.post('/api/obras', {
        data: {
          sigropam: '999224',
          titulo: 'Otro',
          autor: 'Prueba',
          fechaTexto: 'S/F',
          tecnica: 'Óleo',
          disciplina: 'Pintura',
          museo: 'MUNAL',
        },
      })
      expect(crear.ok()).toBe(false)
      // Para el editor la obra de otro acervo no existe: la lectura ya la filtra, así que
      // responde igual que con un id inexistente y no confirma qué hay en otros acervos.
      const revision = await page.request.post(`/api/obras/${ajena.id}/revision`, {
        data: { accion: 'enviar' },
      })
      expect(revision.status()).toBe(404)
      // Las obras de otro acervo ya no le aparecen, ni por la API.
      expect((await page.request.get(`/api/obras/${ajena.id}`)).ok()).toBe(false)
      const lista = await (await page.request.get('/api/obras?limit=200&depth=0')).json()
      expect(lista.docs.every((o: { museo: string }) => o.museo === 'MAM')).toBe(true)
    } finally {
      for (const o of [suya, ajena]) {
        await payload.delete({ collection: 'obras', id: o.id, overrideAccess: true })
      }
      await payload.db.deleteMany({
        collection: 'bitacora',
        where: { sigropam: { in: ['999222', '999223'] } },
      })
    }
  })

  test('el editor no puede cambiarse el rol', async () => {
    const yo = await (await page.request.get('/api/users/me')).json()
    await page.request.patch(`/api/users/${yo.user.id}`, { data: { rol: 'admin' } })
    const despues = await (await page.request.get('/api/users/me')).json()
    expect(despues.user.rol).toBe('editor')
  })
})
