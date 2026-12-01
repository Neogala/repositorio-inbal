// Recorre el sitio desde la portada y revisa todos los enlaces internos:
// que respondan 200 y que las anclas (#seccion) existan en la página destino.
// También revisa que las imágenes y audios locales respondan.
//
// Uso: node scripts/revisar-enlaces.mjs [http://localhost:3000]
const BASE = process.argv[2] || 'http://localhost:3000'
const LIMITE = 800

const visitadas = new Map() // url -> { status, html }
const pendientes = ['/']
const rotos = []
const anclasRotas = []
const recursosRotos = []
const recursosVistos = new Set()

const decode = (s) => s.replace(/&amp;/g, '&')

function enlaces(html) {
  return [...html.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)].map((m) => decode(m[1]))
}

function recursos(html) {
  const src = [...html.matchAll(/\s(?:src|srcSet|srcset)="([^"]+)"/g)].flatMap((m) =>
    decode(m[1])
      .split(',')
      .map((p) => p.trim().split(' ')[0]),
  )
  return src.filter((u) => u.startsWith('/') && !u.startsWith('//'))
}

async function cargar(ruta) {
  if (visitadas.has(ruta)) return visitadas.get(ruta)
  const r = await fetch(BASE + ruta, { redirect: 'manual' })
  const html = r.headers.get('content-type')?.includes('text/html') ? await r.text() : ''
  const res = { status: r.status, html }
  visitadas.set(ruta, res)
  return res
}

while (pendientes.length && visitadas.size < LIMITE) {
  const ruta = pendientes.shift()
  if (visitadas.has(ruta)) continue
  const { status, html } = await cargar(ruta)
  if (status !== 200) continue
  for (const href of enlaces(html)) {
    if (/^(https?:|mailto:|tel:)/.test(href)) continue
    const url = new URL(href, BASE + ruta)
    const destino = url.pathname + url.search
    if (!visitadas.has(destino) && !pendientes.includes(destino)) pendientes.push(destino)
    if (url.hash) anclasRotas.push({ desde: ruta, destino, ancla: url.hash.slice(1), pendiente: true })
  }
  for (const src of recursos(html)) {
    if (recursosVistos.has(src)) continue
    recursosVistos.add(src)
    let r = await fetch(BASE + src, { method: 'HEAD' })
    // Las rutas de archivos de Payload (/api/.../file/...) no responden a HEAD.
    if (r.status >= 400) r = await fetch(BASE + src, { headers: { Range: 'bytes=0-0' } })
    if (r.status >= 400) recursosRotos.push({ desde: ruta, src, status: r.status })
  }
}

for (const [ruta, { status }] of visitadas) {
  if (status !== 200) rotos.push({ ruta, status })
}

const anclasMal = []
for (const a of anclasRotas) {
  const { html } = await cargar(a.destino)
  if (!html.includes(`id="${a.ancla}"`)) anclasMal.push(a)
}

// Quién enlaza a cada página rota.
const origenes = (ruta) => {
  const o = []
  for (const [desde, { html }] of visitadas) {
    if (enlaces(html).some((h) => new URL(h, BASE + desde).pathname + new URL(h, BASE + desde).search === ruta)) o.push(desde)
  }
  return o.slice(0, 3)
}

console.log(`Páginas revisadas: ${visitadas.size}`)
console.log(`Recursos revisados: ${recursosVistos.size}`)
if (rotos.length) {
  console.log(`\nEnlaces rotos (${rotos.length}):`)
  rotos.forEach((r) => console.log(`  ${r.status} ${r.ruta}  <- ${origenes(r.ruta).join(', ')}`))
}
if (anclasMal.length) {
  console.log(`\nAnclas que no existen (${anclasMal.length}):`)
  ;[...new Set(anclasMal.map((a) => `${a.destino}#${a.ancla}  <- ${a.desde}`))].forEach((l) => console.log(`  ${l}`))
}
if (recursosRotos.length) {
  console.log(`\nImágenes o audios rotos (${recursosRotos.length}):`)
  recursosRotos.forEach((r) => console.log(`  ${r.status} ${r.src}  <- ${r.desde}`))
}
const total = rotos.length + anclasMal.length + recursosRotos.length
console.log(total ? `\nError: ${total} problema(s).` : '\nOK: sin enlaces rotos.')
process.exit(total ? 1 : 0)
