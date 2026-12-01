import { expect, test, type Page } from '@playwright/test'
import { randomBytes } from 'crypto'
import { PDFDocument } from 'pdf-lib'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

// INBAL-259: subir un PDF, ligarlo a una obra y consultarlo en su ficha. Solo se ve si la
// obra está publicada; más de 4 MB o un archivo que no es PDF no se aceptan.
type Subida = { status: number; id?: number; texto: string }

// Un PDF válido del tamaño pedido: el relleno va como adjunto para no depender de texto.
async function pdf(kb: number) {
  const doc = await PDFDocument.create()
  doc.addPage([200, 200])
  if (kb > 1)
    await doc.attach(randomBytes(kb * 1024), 'relleno.bin', {
      mimeType: 'application/octet-stream',
    })
  return Buffer.from(await doc.save()).toString('base64')
}

// Desde la página: con la sesión del panel y el origen que pide la protección CSRF.
async function subir(page: Page, nombre: string, kb: number, datos: Record<string, unknown>) {
  const base64 = await pdf(kb)
  return page.evaluate(
    async ([nombre, base64, datos]) => {
      const bytes = Uint8Array.from(atob(base64 as string), (c) => c.charCodeAt(0))
      const form = new FormData()
      form.set('file', new File([bytes], nombre as string, { type: 'application/pdf' }))
      form.set('_payload', JSON.stringify(datos))
      const r = await fetch('/api/documentos', {
        method: 'POST',
        credentials: 'include',
        body: form,
      })
      const texto = await r.text()
      let id: number | undefined
      try {
        id = JSON.parse(texto).doc?.id
      } catch {}
      return { status: r.status, id, texto }
    },
    [nombre, base64, datos] as const,
  ) as Promise<Subida>
}

test.describe('Documentos PDF de las obras', () => {
  test.describe.configure({ mode: 'serial' })
  let page: Page
  let publicada: { id: number; sigropam: string }
  let oculta: { id: number; sigropam: string }
  const creados: number[] = []

  test.beforeAll(async ({ browser }) => {
    await seedTestUser()
    const payload = await getPayload({ config })
    const buscar = async (pub: boolean) =>
      (
        await payload.find({
          collection: 'obras',
          where: { publicada: { equals: pub } },
          depth: 0,
          limit: 1,
        })
      ).docs[0]
    const p = await buscar(true)
    publicada = { id: p.id, sigropam: p.sigropam ?? '' }
    // Una obra oculta temporal: el documento ligado solo a ella no debe verse.
    const sigropam = `95${Date.now().toString().slice(-7)}`
    const o = await payload.create({
      collection: 'obras',
      data: {
        titulo: 'Obra oculta de prueba',
        sigropam,
        museo: 'MAM',
        fechaTexto: 'S/F',
        tecnica: 'Óleo sobre tela',
        disciplina: 'Pintura',
        publicada: false,
      },
      overrideAccess: true,
    })
    oculta = { id: o.id, sigropam }
    page = await browser.newPage()
    await login({ page, user: testUser })
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })
    for (const id of creados) await payload.delete({ collection: 'documentos', id })
    if (oculta) await payload.delete({ collection: 'obras', id: oculta.id, overrideAccess: true })
    await page?.close()
    await cleanupTestUser()
  })

  test('un PDF ligado a una obra publicada se consulta en su ficha', async ({ request }) => {
    const r = await subir(page, 'ficha-prueba.pdf', 20, {
      titulo: 'Ficha técnica de prueba',
      descripcion: 'Documento de prueba.',
      obras: [publicada.id],
    })
    expect(r.status, r.texto).toBe(201)
    creados.push(r.id!)

    await page.goto(`/obras/${publicada.sigropam}`)
    const liga = page
      .locator('#documentos')
      .locator('..')
      .getByRole('link', {
        name: /Ficha técnica de prueba/,
      })
    await expect(liga).toBeVisible()
    await expect(page.getByText('Documento de prueba.')).toBeVisible()
    // El visitante (sin sesión) puede abrirlo.
    const archivo = await request.get((await liga.getAttribute('href'))!)
    expect(archivo.status()).toBe(200)
    expect(archivo.headers()['content-type']).toContain('application/pdf')
  })

  test('el documento de una obra oculta no se ve ni se descarga', async ({ request }) => {
    const r = await subir(page, 'oculta-prueba.pdf', 5, {
      titulo: 'Documento de obra oculta',
      obras: [oculta.id],
    })
    expect(r.status, r.texto).toBe(201)
    creados.push(r.id!)
    const api = await request.get(`/api/documentos/${r.id}`)
    expect(api.ok()).toBe(false)
    const lista = await (await request.get('/api/documentos?limit=50&depth=0')).json()
    expect(lista.docs.map((d: { id: number }) => d.id)).not.toContain(r.id)
  })

  test('un archivo que no es PDF no se acepta y lo explica en español', async () => {
    const r = await page.evaluate(async (obra) => {
      const form = new FormData()
      form.set('file', new File(['hola, no soy un PDF'], 'falso.pdf', { type: 'application/pdf' }))
      form.set('_payload', JSON.stringify({ titulo: 'Falso', obras: [obra] }))
      const res = await fetch('/api/documentos', {
        method: 'POST',
        credentials: 'include',
        body: form,
      })
      return { status: res.status, texto: await res.text() }
    }, publicada.id)
    expect(r.status).toBe(400)
    expect(r.texto).toContain('Solo se aceptan archivos PDF.')
    expect(r.texto).not.toMatch(/is not allowed|unknown error/i)
  })

  test('más de 4 MB no se acepta y lo explica', async () => {
    const r = await subir(page, 'grande.pdf', 4300, {
      titulo: 'Demasiado grande',
      obras: [publicada.id],
    })
    expect(r.status).toBe(400)
    expect(r.texto).toContain('4 MB')
    if (r.id) creados.push(r.id)
  })
})
