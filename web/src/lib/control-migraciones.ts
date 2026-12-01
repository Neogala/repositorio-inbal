type Consulta = (sql: string) => Promise<{ rows: Record<string, unknown>[] }>

export function validarConexionMigraciones(connectionString: string | undefined) {
  if (!connectionString) throw new Error('Falta DATABASE_URL para migrar.')
  let url: URL
  try {
    url = new URL(connectionString)
  } catch {
    throw new Error('DATABASE_URL no es una URL válida.')
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new Error('DATABASE_URL debe usar el protocolo Postgres.')
  }
  if ((url.searchParams.get('port') ?? url.port) === '6543') {
    throw new Error('Las migraciones requieren la conexión de sesión 5432, no el pooler 6543.')
  }
  return connectionString
}

export async function comprobarMigraciones(query: Consulta, nombres: string[]) {
  const tabla = await query(`SELECT to_regclass('public.payload_migrations') AS existe`)
  const filas = tabla.rows[0]?.existe
    ? (await query('SELECT name, batch FROM public.payload_migrations')).rows
    : []
  if (filas.some((fila) => fila.batch === -1)) {
    throw new Error(
      'La base recibió push de desarrollo. Revisar su historial antes de migrar o compilar.',
    )
  }
  const aplicadas = new Set(filas.map((fila) => fila.name))
  const pendientes = nombres.filter((nombre) => !aplicadas.has(nombre))
  if (pendientes.length) {
    throw new Error(
      `Migraciones pendientes: ${pendientes.join(', ')}. Ejecutar npm run migrate antes del despliegue.`,
    )
  }
}

export async function conBloqueoMigraciones<T>(query: Consulta, ejecutar: () => Promise<T>) {
  // Dos enteros fijos: el bloqueo pertenece a esta base y a esta sesión.
  const { rows } = await query('SELECT pg_try_advisory_lock(193628, 1) AS adquirido')
  if (!rows[0]?.adquirido)
    throw new Error('Ya hay otra migración en curso. Reintentar al terminar.')
  try {
    return await ejecutar()
  } finally {
    await query('SELECT pg_advisory_unlock(193628, 1)')
  }
}
