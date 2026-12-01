#!/usr/bin/env node
/**
 * INBAL-319: deja la colección Acervos de un ambiente con los 18 acervos definitivos
 * (src/lib/museos.ts): renombra, ordena, crea los que faltan (ocultos, para que se
 * completen en el panel) y borra los que ya no forman parte de la colección, después de
 * quitarlos de la galería del inicio. Trabaja por la API REST con una cuenta de
 * administrador, igual que el panel: corren los hooks y el sitio se revalida.
 *
 * Por omisión solo SIMULA e imprime el plan. Con `aplicar` hace los cambios.
 * No borra un acervo si todavía tiene obras o usuarios con su clave: lo avisa.
 *
 *   SITIO=https://... ADMIN_EMAIL=... ADMIN_PASSWORD=... \
 *   [ENLACE_COMPARTIR=<liga de Vercel con _vercel_share>] \
 *   node scripts/acervos-definitivos.mjs [aplicar]
 */
import { MUSEOS } from '../src/lib/museos.ts'

// Clave -> slug de su página en /acervos (los que ya existían conservan el suyo).
const SLUGS = {
  MAM: 'mam',
  MUNAL: 'munal',
  MACG: 'carrillo-gil',
  MTAC: 'tamayo',
  MUNAE: 'munae',
  MNSC: 'san-carlos',
  MPBA: 'bellas-artes',
  GPBA: 'gerencia-bellas-artes',
  MMDR: 'mural-diego-rivera',
  MCEDRFK: 'casa-estudio',
  CAPILLA: 'capilla-alfonsina',
  EXTERESA: 'ex-teresa',
  SAPS: 'saps',
  LAA: 'laboratorio-arte-alameda',
  ENPEG: 'la-esmeralda',
  MACJ: 'ciudad-juarez',
  IAGO: 'iago',
  CENCROPAM: 'cencropam',
}

// Siglas visibles de los acervos que se crean (los demás conservan las suyas).
const SIGLAS_NUEVAS = {
  GPBA: 'GPBA',
  EXTERESA: 'EX TERESA',
  LAA: 'LAA',
  ENPEG: 'LA ESMERALDA',
}

// Claves de los acervos que salen: se revisa que no queden obras ni usuarios con ellas.
const CLAVES_RETIRADAS = ['MNARQ', 'SPM', 'ICC', 'MAMGP', 'MCDR', 'MCA', 'MJLC']

const aplicar = process.argv.includes('aplicar')
const sitio = process.env.SITIO?.replace(/\/$/, '')
const { ADMIN_EMAIL, ADMIN_PASSWORD, ENLACE_COMPARTIR } = process.env
if (!sitio || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error('Faltan SITIO, ADMIN_EMAIL o ADMIN_PASSWORD.')
  process.exit(1)
}
if (MUSEOS.length !== 18 || MUSEOS.some((m) => !SLUGS[m.value])) {
  console.error('La lista de src/lib/museos.ts no coincide con SLUGS de este script.')
  process.exit(1)
}

const normal = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()

let galletas = ''
async function api(ruta, { method = 'GET', body, token } = {}) {
  const r = await fetch(`${sitio}${ruta}`, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `JWT ${token}` } : {}),
      ...(galletas ? { cookie: galletas } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  })
  const texto = await r.text()
  let json = null
  try {
    json = JSON.parse(texto)
  } catch {}
  if (!r.ok) throw new Error(`${method} ${ruta} -> ${r.status} ${texto.slice(0, 300)}`)
  return json
}

// Liga de Vercel con _vercel_share: deja la cookie de acceso al despliegue protegido.
if (ENLACE_COMPARTIR) {
  const r = await fetch(ENLACE_COMPARTIR, { redirect: 'manual' })
  galletas = (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ')
}

const { token } = await api('/api/users/login', {
  method: 'POST',
  body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
})
if (!token) throw new Error('El inicio de sesión no devolvió token.')

const { docs: acervos } = await api('/api/acervos?limit=500&depth=0&sort=orden', { token })
const porSlug = new Map(acervos.map((a) => [a.slug, a]))
const slugsDefinitivos = new Set(Object.values(SLUGS))

const cambios = []
const crear = []
MUSEOS.forEach((m, i) => {
  const slug = SLUGS[m.value]
  const orden = (i + 1) * 10
  const actual = porSlug.get(slug)
  if (!actual) {
    crear.push({
      slug,
      nombre: m.label,
      siglas: SIGLAS_NUEVAS[m.value] ?? m.value,
      semblanza: 'Semblanza pendiente.',
      publicada: false,
      orden,
    })
    return
  }
  const data = {}
  if (actual.nombre !== m.label) data.nombre = m.label
  if (actual.orden !== orden) data.orden = orden
  if (Object.keys(data).length) cambios.push({ id: actual.id, slug, antes: actual.nombre, data })
})

// Duplicados: otro registro con el mismo nombre que uno definitivo.
const nombresDefinitivos = new Map(MUSEOS.map((m) => [normal(m.label), SLUGS[m.value]]))
const duplicados = acervos.filter(
  (a) =>
    nombresDefinitivos.has(normal(a.nombre)) && nombresDefinitivos.get(normal(a.nombre)) !== a.slug,
)

const sobrantes = acervos.filter((a) => !slugsDefinitivos.has(a.slug))

// Obras y usuarios que aún usan una clave que sale (o la clave de un sobrante).
const clavesQueSalen = [
  ...new Set([...CLAVES_RETIRADAS, ...sobrantes.map((a) => a.claveObras).filter(Boolean)]),
]
const obrasPorClave = {}
for (const clave of clavesQueSalen) {
  const q = new URLSearchParams({
    limit: '1',
    depth: '0',
    'where[museo][equals]': clave,
    trash: 'true',
  })
  const { totalDocs } = await api(`/api/obras?${q}`, { token })
  if (totalDocs) obrasPorClave[clave] = totalDocs
}
const { docs: usuarios } = await api('/api/users?limit=500&depth=0', { token })
const usuariosAfectados = usuarios.filter((u) => clavesQueSalen.includes(u.acervo))

const bloqueados = new Set(
  sobrantes
    .filter(
      (a) =>
        a.claveObras &&
        (obrasPorClave[a.claveObras] || usuariosAfectados.some((u) => u.acervo === a.claveObras)),
    )
    .map((a) => a.id),
)
const borrar = sobrantes.filter((a) => !bloqueados.has(a.id))

const inicio = await api('/api/globals/inicio?depth=0', { token })
const galeria = (inicio.acervosGaleria ?? []).map((v) => (typeof v === 'object' ? v.id : v))
const idsBorrar = new Set(borrar.map((a) => a.id))
const galeriaNueva = galeria.filter((id) => !idsBorrar.has(id))

// ---------- Plan ----------
console.log(`${aplicar ? 'APLICANDO' : 'SIMULACIÓN'} en ${sitio}`)
console.log(`Acervos hoy: ${acervos.length}. Definitivos: ${MUSEOS.length}.`)
console.log(`\nRenombrar u ordenar (${cambios.length}):`)
for (const c of cambios)
  console.log(
    `  ${c.slug}: ${c.data.nombre ? `"${c.antes}" -> "${c.data.nombre}"` : 'mismo nombre'}${c.data.orden ? `, orden ${c.data.orden}` : ''}`,
  )
console.log(`\nCrear ocultos, con semblanza pendiente (${crear.length}):`)
for (const c of crear) console.log(`  ${c.slug}: ${c.nombre} [${c.siglas}]`)
console.log(`\nBorrar (${borrar.length}):`)
for (const a of borrar) console.log(`  ${a.id} ${a.slug}: ${a.nombre}`)
if (bloqueados.size) {
  console.log('\nNO se borran porque aún tienen obras o usuarios:')
  for (const a of sobrantes.filter((s) => bloqueados.has(s.id)))
    console.log(`  ${a.id} ${a.slug} (${a.claveObras})`)
}
if (Object.keys(obrasPorClave).length) console.log('\nObras con claves que salen:', obrasPorClave)
if (usuariosAfectados.length)
  console.log(
    '\nUsuarios con acervo que sale:',
    usuariosAfectados.map((u) => `${u.id} ${u.acervo}`).join(', '),
  )
if (duplicados.length)
  console.log(
    '\nDuplicados por nombre (revisar a mano):',
    duplicados.map((a) => `${a.id} ${a.slug}`).join(', '),
  )
console.log(`\nGalería del inicio: ${galeria.length} -> ${galeriaNueva.length} acervos.`)

if (!aplicar) {
  console.log('\nNada cambió. Para aplicar: agrega `aplicar`.')
  process.exit(0)
}

// ---------- Aplicar ----------
if (galeriaNueva.length !== galeria.length) {
  await api('/api/globals/inicio', {
    method: 'POST',
    token,
    body: { acervosGaleria: galeriaNueva },
  })
  console.log('Galería del inicio actualizada.')
}
for (const c of cambios) {
  await api(`/api/acervos/${c.id}`, { method: 'PATCH', token, body: c.data })
  console.log(`Actualizado ${c.slug}.`)
}
for (const c of crear) {
  const { doc } = await api('/api/acervos', { method: 'POST', token, body: c })
  console.log(`Creado ${c.slug} (id ${doc.id}).`)
}
for (const a of borrar) {
  await api(`/api/acervos/${a.id}`, { method: 'DELETE', token })
  console.log(`Borrado ${a.slug}.`)
}

const { docs: final } = await api('/api/acervos?limit=500&depth=0&sort=orden', { token })
console.log(`\nAcervos ahora: ${final.length}`)
for (const a of final)
  console.log(`  ${a.orden} ${a.nombre}${a.publicada === false ? ' (oculto)' : ''}`)
