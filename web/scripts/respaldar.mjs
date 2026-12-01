// Respaldo de la base (pg_dump en formato custom) y, si se pide, de los archivos
// subidos al CMS (media/ y audios/). Guarda en web/respaldos/ y conserva los
// últimos 14 de cada tipo.
//
// Uso:
//   npm run respaldar                  solo la base
//   npm run respaldar -- con-archivos  base + imágenes y audios
//
// Usa pg_dump si está instalado; si no, el del contenedor de Docker
// (docker compose, desarrollo). En producción conviene además el respaldo
// automático del proveedor de Postgres (Neon, RDS, etc.).
//
// Restaurar: pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" <archivo.dump>
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const destino = path.join(web, 'respaldos')
const CONSERVAR = 14

process.loadEnvFile?.(path.join(web, '.env'))
const url = process.env.DATABASE_URL
if (!url) {
  console.error('Falta DATABASE_URL (ver .env.example)')
  process.exit(1)
}

fs.mkdirSync(destino, { recursive: true })
const sello = new Date()
  .toISOString()
  .slice(0, 16)
  .replace(/[-:T]/g, '')
  .replace(/(\d{8})/, '$1-')
const archivoBase = path.join(destino, `base-${sello}.dump`)

const hayPgDump = spawnSync('pg_dump', ['--version']).status === 0
if (hayPgDump) {
  execFileSync('pg_dump', ['--format=custom', '--no-owner', `--file=${archivoBase}`, url], {
    stdio: 'inherit',
  })
} else {
  // El contenedor no ve "localhost" del host: se conecta a su propia base con
  // el usuario y el nombre de DATABASE_URL.
  const { username, pathname } = new URL(url)
  const salida = fs.openSync(archivoBase, 'w')
  const r = spawnSync(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'postgres',
      'pg_dump',
      '--format=custom',
      '--no-owner',
      '-U',
      username,
      '-d',
      pathname.slice(1),
    ],
    { cwd: web, stdio: ['ignore', salida, 'inherit'] },
  )
  fs.closeSync(salida)
  if (r.status !== 0) {
    fs.rmSync(archivoBase, { force: true })
    console.error('No se pudo respaldar: instala pg_dump o levanta la base con npm run db:up')
    process.exit(1)
  }
}
console.log(
  `Base: ${path.relative(web, archivoBase)} (${(fs.statSync(archivoBase).size / 1024 / 1024).toFixed(1)} MB)`,
)

if (process.argv.includes('con-archivos')) {
  const carpetas = ['media', 'audios'].filter((c) => fs.existsSync(path.join(web, c)))
  if (carpetas.length) {
    const archivoArchivos = path.join(destino, `archivos-${sello}.tar.gz`)
    execFileSync('tar', ['-czf', archivoArchivos, ...carpetas], { cwd: web, stdio: 'inherit' })
    console.log(
      `Archivos: ${path.relative(web, archivoArchivos)} (${(fs.statSync(archivoArchivos).size / 1024 / 1024).toFixed(1)} MB)`,
    )
  }
}

// Conserva solo los más recientes de cada tipo.
for (const prefijo of ['base-', 'archivos-']) {
  const viejos = fs
    .readdirSync(destino)
    .filter((f) => f.startsWith(prefijo))
    .sort()
    .reverse()
    .slice(CONSERVAR)
  for (const f of viejos) fs.rmSync(path.join(destino, f))
}
