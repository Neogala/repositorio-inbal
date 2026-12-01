'use client'

// Vista de usuarios del panel (reemplaza la tabla de Payload) y su modal de alta
// y edición. El formulario genérico de Payload no sirve aquí: abre a todo lo ancho,
// pide la contraseña dos veces y deja el rol y el acceso fuera de la vista.
import { SetStepNav, toast, useAuth, useListDrawerContext } from '@payloadcms/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { nombreDeRol, ROLES, TODOS_LOS_ACERVOS, trabajaEnAcervo, type Rol } from '@/access/roles'
import { LARGO_MINIMO_CONTRASENA } from '@/lib/contrasena'
import {
  ACERVOS_DE_RESPALDO,
  opcionesDeAcervos,
  type AcervoConClave,
  type OpcionAcervo,
} from '@/lib/claves-acervo'

type Usuario = {
  id: number
  email: string
  nombre?: string | null
  rol?: Rol | null
  acervo?: string | null
  validaDerechos?: boolean | null
  exportaExcel?: boolean | null
  activo?: boolean | null
  createdAt: string
  updatedAt: string
}

const fecha = (s: string) =>
  new Date(s).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })

type Filtro = 'todos' | Rol | 'desactivadas'

const FILTROS: { valor: Filtro; etiqueta: string }[] = [
  { valor: 'todos', etiqueta: 'Todos' },
  { valor: 'admin', etiqueta: 'Superadministradores' },
  { valor: 'contenidos', etiqueta: 'Contenidos' },
  { valor: 'responsable', etiqueta: 'Responsables' },
  { valor: 'editor', etiqueta: 'Editores' },
  { valor: 'desactivadas', etiqueta: 'Desactivadas' },
]

// Rol y alcance en una línea: "Editor de acervo · MAM".
function rolYAcervo(u: Usuario): string {
  if (!trabajaEnAcervo(u)) return nombreDeRol(u.rol)
  const acervo =
    u.acervo === TODOS_LOS_ACERVOS ? 'Todos los acervos' : u.acervo || 'Sin acervo asignado'
  return `${nombreDeRol(u.rol)} · ${acervo}`
}

const cumple = (u: Usuario, f: Filtro) =>
  f === 'todos'
    ? true
    : f === 'desactivadas'
      ? u.activo === false
      : u.activo !== false && (u.rol ?? 'editor') === f

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

const sinAcentos = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

// Activas antes que desactivadas, de más a menos permisos, luego por nombre.
const ORDEN_ROL: Rol[] = ['admin', 'contenidos', 'responsable', 'editor']
function ordenar(a: Usuario, b: Usuario) {
  const peso = (u: Usuario) =>
    (u.activo === false ? 10 : 0) + Math.max(0, ORDEN_ROL.indexOf(u.rol ?? 'editor'))
  return peso(a) - peso(b) || (a.nombre || a.email).localeCompare(b.nombre || b.email, 'es')
}

export function ListaUsuarios() {
  const { isInDrawer, onSelect } = useListDrawerContext()
  const { user } = useAuth<Usuario>()
  const [usuarios, setUsuarios] = useState<Usuario[]>([])
  const [cargando, setCargando] = useState(true)
  const [editando, setEditando] = useState<Usuario | 'nuevo' | null>(null)
  const [version, setVersion] = useState(0)
  const [q, setQ] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('todos')
  // Estables: el modal registra su manejo de teclado una sola vez al abrir.
  const cerrarModal = useCallback(() => setEditando(null), [])
  const recargar = useCallback(() => setVersion((v) => v + 1), [])

  useEffect(() => {
    let vigente = true
    fetch('/api/users?limit=200&depth=0', { credentials: 'include' })
      .then((r) => r.json())
      .then((r) => {
        if (!vigente) return
        setUsuarios(r.docs)
        setCargando(false)
      })
      .catch(() => vigente && toast.error('No se pudieron cargar los usuarios.'))
    return () => {
      vigente = false
    }
  }, [version])

  const conteo = (f: Filtro) => usuarios.filter((u) => cumple(u, f)).length
  const texto = sinAcentos(q.trim())
  const visibles = usuarios
    .filter((u) => cumple(u, filtro))
    .filter((u) => !texto || sinAcentos(`${u.nombre ?? ''} ${u.email}`).includes(texto))
    .sort(ordenar)
  const soloYo = !cargando && usuarios.length === 1 && usuarios[0].id === user?.id

  const resumen = cargando
    ? 'Cargando…'
    : [
        plural(usuarios.length, 'persona', 'personas'),
        plural(conteo('admin'), 'administrador', 'administradores'),
        plural(conteo('editor'), 'editor', 'editores'),
        conteo('desactivadas')
          ? plural(conteo('desactivadas'), 'desactivada', 'desactivadas')
          : null,
      ]
        .filter(Boolean)
        .join(' · ')

  return (
    <div className="inbal-galeria">
      {!isInDrawer && <SetStepNav nav={[{ label: 'Usuarios' }]} />}
      <header className="inbal-galeria__cabeza">
        <div>
          <h1>Usuarios</h1>
          <p>{resumen}</p>
        </div>
        <div className="inbal-galeria__herramientas">
          {usuarios.length > 1 && (
            <label className="inbal-buscar">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <span className="inbal-oculto">Buscar usuarios</span>
              <input
                type="search"
                placeholder="Nombre o correo"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
          )}
          <button
            type="button"
            className="inbal-btn inbal-btn--primario"
            onClick={() => setEditando('nuevo')}
          >
            + Nuevo usuario
          </button>
        </div>
      </header>

      {usuarios.length > 1 && (
        <div className="inbal-chips" role="group" aria-label="Filtrar usuarios">
          {FILTROS.filter((f) => f.valor !== 'desactivadas' || conteo('desactivadas') > 0).map(
            (f) => (
              <button
                key={f.valor}
                type="button"
                className="inbal-chip"
                aria-pressed={filtro === f.valor}
                onClick={() => setFiltro(f.valor)}
              >
                {f.etiqueta}
                <span>{conteo(f.valor)}</span>
              </button>
            ),
          )}
        </div>
      )}

      <div className="inbal-usuarios-pagina">
        <div>
          <div className="inbal-usuarios">
            <div className="inbal-usuarios__titulos" aria-hidden="true">
              <span />
              <span>Persona</span>
              <span>Rol</span>
              <span>Estado</span>
              <span>Alta</span>
              <span />
            </div>
            {cargando ? (
              Array.from({ length: 3 }, (_, i) => (
                <div key={i} className="inbal-usuario inbal-tarjeta--cargando" />
              ))
            ) : visibles.length === 0 ? (
              <div className="inbal-vacio inbal-vacio--compacto">
                <b>Nadie coincide</b>
                <p>Prueba con otro nombre o quita el filtro.</p>
                <button
                  type="button"
                  className="inbal-btn"
                  onClick={() => {
                    setQ('')
                    setFiltro('todos')
                  }}
                >
                  Quitar filtros
                </button>
              </div>
            ) : (
              visibles.map((u) => {
                const nombre = u.nombre || u.email.split('@')[0]
                const yo = user?.id === u.id
                const activa = u.activo !== false
                return (
                  <button
                    key={u.id}
                    type="button"
                    className={`inbal-usuario ${activa ? '' : 'inbal-usuario--inactivo'}`}
                    onClick={() =>
                      isInDrawer && onSelect
                        ? onSelect({ collectionSlug: 'users', doc: u, docID: String(u.id) })
                        : setEditando(u)
                    }
                  >
                    <span className="inbal-usuario__avatar" aria-hidden="true">
                      {nombre.charAt(0).toUpperCase()}
                    </span>
                    <span className="inbal-usuario__datos">
                      <b>
                        <span className="inbal-usuario__nombre">{nombre}</span>
                        {yo && <span className="inbal-pill inbal-pill--aviso">Tú</span>}
                      </b>
                      <small>{u.email}</small>
                    </span>
                    <span className="inbal-usuario__rol">{rolYAcervo(u)}</span>
                    <span>
                      <span
                        className={`inbal-pill ${activa ? 'inbal-pill--ok' : 'inbal-pill--error'}`}
                      >
                        {activa ? 'Activa' : 'Desactivada'}
                      </span>
                    </span>
                    <span className="inbal-usuario__fecha">{fecha(u.createdAt)}</span>
                    <span className="inbal-usuario__ir" aria-hidden="true">
                      →
                    </span>
                  </button>
                )
              })
            )}
          </div>

          {soloYo && (
            <div className="inbal-invitar">
              <b className="inbal-invitar__titulo">Por ahora solo tú tienes acceso</b>
              <p>
                Con <b>+ Nuevo usuario</b> das de alta a las personas del INBAL que van a trabajar
                en el panel. Cada quien entra con su correo y su propia contraseña.
              </p>
            </div>
          )}
        </div>

        {!isInDrawer && (
          <aside className="inbal-ayuda" aria-label="Cómo funcionan los accesos">
            <h2>Cómo funcionan los accesos</h2>
            <section>
              <h3>Roles</h3>
              {ROLES.map((r) => (
                <p key={r.valor}>
                  <b>{r.titulo}.</b> {r.detalle}
                </p>
              ))}
              <p>
                Editores y responsables trabajan en un solo acervo; sin acervo no ven obras. Validar
                derechos de imagen y exportar a Excel son permisos aparte que se marcan en cada
                persona.
              </p>
            </section>
            <section>
              <h3>Seguridad</h3>
              <ul>
                <li>Contraseñas de al menos {LARGO_MINIMO_CONTRASENA} caracteres.</li>
                <li>Tras 5 intentos fallidos, la cuenta se bloquea 15 minutos.</li>
                <li>La sesión se cierra sola a las 2 horas.</li>
              </ul>
            </section>
            <section>
              <h3>Cuando alguien se va</h3>
              <p>
                Desactiva su cuenta en lugar de borrarla: ya no puede entrar y el historial de las
                obras conserva su nombre.
              </p>
            </section>
          </aside>
        )}
      </div>

      {editando !== null && (
        <ModalUsuario
          usuario={editando === 'nuevo' ? null : editando}
          esUnoMismo={editando !== 'nuevo' && user?.id === editando.id}
          alCerrar={cerrarModal}
          alGuardar={recargar}
        />
      )}
    </div>
  )
}

// Sin letras que se confunden al dictarla o copiarla a mano (0/O, 1/l/I).
const ALFABETO = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function generarContrasena(largo = 16): string {
  const bytes = crypto.getRandomValues(new Uint8Array(largo))
  return Array.from(bytes, (b) => ALFABETO[b % ALFABETO.length]).join('')
}

type Errores = Partial<
  Record<
    | 'email'
    | 'password'
    | 'nombre'
    | 'rol'
    | 'acervo'
    | 'validaDerechos'
    | 'exportaExcel'
    | 'activo',
    string
  >
>

// Payload responde { errors: [{ message, data: { errors: [{ path, message }] } }] }.
function leerErrores(cuerpo: unknown): { campos: Errores; general?: string } {
  const primero = (
    cuerpo as {
      errors?: { message?: string; data?: { errors?: { path: string; message: string }[] } }[]
    }
  )?.errors?.[0]
  const campos: Errores = {}
  for (const e of primero?.data?.errors ?? []) campos[e.path as keyof Errores] = e.message
  return { campos, general: Object.keys(campos).length ? undefined : primero?.message }
}

function ModalUsuario({
  usuario,
  esUnoMismo,
  alCerrar,
  alGuardar,
}: {
  usuario: Usuario | null
  esUnoMismo: boolean
  alCerrar: () => void
  alGuardar: () => void
}) {
  const nuevo = usuario === null
  const [nombre, setNombre] = useState(usuario?.nombre ?? '')
  const [email, setEmail] = useState(usuario?.email ?? '')
  const [rol, setRol] = useState<Rol>(usuario?.rol ?? 'editor')
  const [acervo, setAcervo] = useState<string>(usuario?.acervo ?? '')
  const [validaDerechos, setValidaDerechos] = useState(usuario?.validaDerechos === true)
  const [exportaExcel, setExportaExcel] = useState(usuario?.exportaExcel === true)
  // Null mientras se lee el catálogo de Acervos.
  const [opciones, setOpciones] = useState<OpcionAcervo[] | null>(null)
  const [activo, setActivo] = useState(usuario?.activo !== false)
  const [cambiarContrasena, setCambiarContrasena] = useState(nuevo)
  const [password, setPassword] = useState('')
  const [verContrasena, setVerContrasena] = useState(false)
  const [errores, setErrores] = useState<Errores>({})
  const [guardando, setGuardando] = useState(false)
  const [confirmarBorrado, setConfirmarBorrado] = useState(false)
  const caja = useRef<HTMLFormElement>(null)
  const primerCampo = useRef<HTMLInputElement>(null)

  // Foco al abrir, Esc para cerrar, Tab no se sale del modal y el foco vuelve al
  // botón que lo abrió.
  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null
    primerCampo.current?.focus()
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === 'Escape') alCerrar()
      if (e.key !== 'Tab' || !caja.current) return
      const enfocables = caja.current.querySelectorAll<HTMLElement>(
        'input, button, [tabindex]:not([tabindex="-1"])',
      )
      const visibles = Array.from(enfocables).filter((el) => !el.hasAttribute('disabled'))
      const primero = visibles[0]
      const ultimo = visibles[visibles.length - 1]
      if (e.shiftKey && document.activeElement === primero) {
        e.preventDefault()
        ultimo?.focus()
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault()
        primero?.focus()
      }
    }
    document.addEventListener('keydown', alTeclear)
    return () => {
      document.removeEventListener('keydown', alTeclear)
      previo?.focus()
    }
  }, [alCerrar])

  // Si algo falló, lleva al primer campo con error: puede estar fuera de la vista.
  useEffect(() => {
    const campo = caja.current?.querySelector<HTMLElement>(
      '.inbal-campo--error input, .inbal-campo__error',
    )
    campo?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    if (campo instanceof HTMLInputElement) campo.focus({ preventScroll: true })
  }, [errores])

  const contrasenaCorta = cambiarContrasena && password.length < LARGO_MINIMO_CONTRASENA
  const iniciales = (nombre || email || '+').charAt(0).toUpperCase()

  useEffect(() => {
    const control = new AbortController()
    // INBAL-325: las opciones son el catálogo vigente de Acervos, con su nombre de hoy,
    // aunque el acervo aún no tenga obras o no esté publicado.
    const asignado = usuario?.acervo ?? null
    fetch(
      '/api/acervos?pagination=false&depth=0&sort=orden&select[nombre]=true&select[slug]=true&select[claveObras]=true',
      { credentials: 'include', cache: 'no-store', signal: control.signal },
    )
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { docs: AcervoConClave[] }) => setOpciones(opcionesDeAcervos(d.docs, asignado)))
      .catch((e: unknown) => {
        if (control.signal.aborted) return
        console.error('No se pudo leer el catálogo de acervos', e)
        setOpciones(opcionesDeAcervos(ACERVOS_DE_RESPALDO, asignado))
      })
    return () => control.abort()
  }, [usuario?.acervo])

  async function guardar(e: React.FormEvent) {
    e.preventDefault()
    if (contrasenaCorta) {
      setErrores({
        password: `La contraseña debe tener al menos ${LARGO_MINIMO_CONTRASENA} caracteres.`,
      })
      return
    }
    setGuardando(true)
    setErrores({})
    const datos: Record<string, unknown> = { nombre: nombre.trim() || null, email: email.trim() }
    if (!esUnoMismo) {
      Object.assign(datos, {
        rol,
        activo,
        // Un solo acervo, y solo para editores y responsables.
        acervo: trabajaEnAcervo({ id: 0, rol }) ? acervo || null : null,
        validaDerechos: rol === 'admin' ? false : validaDerechos,
        // El superadministrador siempre exporta (INBAL-327).
        exportaExcel: rol === 'admin' ? true : exportaExcel,
      })
    }
    if (cambiarContrasena) datos.password = password
    const r = await fetch(nuevo ? '/api/users' : `/api/users/${usuario?.id}`, {
      method: nuevo ? 'POST' : 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(datos),
    }).catch(() => null)
    setGuardando(false)
    if (!r?.ok) {
      const { campos, general } = leerErrores(await r?.json().catch(() => null))
      setErrores(campos)
      toast.error(general ?? 'Revisa los campos marcados.')
      return
    }
    toast.success(nuevo ? 'Usuario creado' : 'Cambios guardados')
    alGuardar()
    alCerrar()
  }

  async function desbloquear() {
    const r = await fetch('/api/users/unlock', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: usuario?.email }),
    }).catch(() => null)
    if (r?.ok) toast.success('Cuenta desbloqueada: ya puede volver a intentar.')
    else toast.error('No se pudo desbloquear la cuenta.')
  }

  async function borrar() {
    const r = await fetch(`/api/users/${usuario?.id}`, {
      method: 'DELETE',
      credentials: 'include',
    }).catch(() => null)
    if (!r?.ok) {
      const d = await r?.json().catch(() => null)
      toast.error(d?.errors?.[0]?.message ?? 'No se pudo eliminar el usuario.')
      setConfirmarBorrado(false)
      return
    }
    toast.success('Usuario eliminado.')
    alGuardar()
    alCerrar()
  }

  return createPortal(
    <div className="inbal-dialogo" onClick={alCerrar}>
      <form
        ref={caja}
        className="inbal-dialogo__caja"
        role="dialog"
        aria-modal="true"
        aria-labelledby="usuario-titulo"
        onClick={(e) => e.stopPropagation()}
        onSubmit={guardar}
        noValidate
      >
        <header className="inbal-dialogo__cabeza">
          <span className="inbal-usuario__avatar" aria-hidden="true">
            {iniciales}
          </span>
          <div>
            <h2 id="usuario-titulo">
              {nuevo ? 'Nuevo usuario' : usuario?.nombre || usuario?.email}
            </h2>
            <p>
              {nuevo
                ? 'Va a poder entrar al panel con su correo y contraseña.'
                : [
                    usuario?.nombre ? usuario.email : null,
                    esUnoMismo ? 'Tu cuenta' : null,
                    `Alta: ${fecha(usuario?.createdAt ?? '')}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
            </p>
          </div>
          {/* La misma píldora "× Cerrar Esc" del selector y de los cajones. */}
          <button
            type="button"
            className="inbal-selector__cerrar inbal-dialogo__cerrar"
            onClick={alCerrar}
            aria-label="Cerrar"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
            Cerrar
            <kbd aria-hidden="true">Esc</kbd>
          </button>
        </header>

        <div className="inbal-dialogo__cuerpo">
          <section className="inbal-dialogo__seccion">
            <h3>Datos</h3>
            <Campo
              id="usuario-nombre"
              etiqueta="Nombre"
              ayuda="Como se muestra en el panel."
              error={errores.nombre}
            >
              <input
                ref={primerCampo}
                id="usuario-nombre"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Por ejemplo: Vania Ramírez"
                autoComplete="off"
              />
            </Campo>
            <Campo id="usuario-correo" etiqueta="Correo" error={errores.email}>
              <input
                id="usuario-correo"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nombre@inba.gob.mx"
                autoComplete="off"
                required
              />
            </Campo>
          </section>

          <section className="inbal-dialogo__seccion">
            <h3>Rol</h3>
            <div className="inbal-roles" role="radiogroup" aria-label="Rol">
              {ROLES.map((r) => (
                <label
                  key={r.valor}
                  className={`inbal-rol ${rol === r.valor ? 'inbal-rol--elegido' : ''} ${esUnoMismo ? 'inbal-rol--fijo' : ''}`}
                >
                  <input
                    type="radio"
                    name="rol"
                    value={r.valor}
                    checked={rol === r.valor}
                    disabled={esUnoMismo}
                    onChange={() => setRol(r.valor)}
                  />
                  <b>{r.titulo}</b>
                  <small>{r.detalle}</small>
                </label>
              ))}
            </div>
            {esUnoMismo && <p className="inbal-dialogo__nota">No puedes cambiar tu propio rol.</p>}
            {errores.rol && <p className="inbal-campo__error">{errores.rol}</p>}
          </section>

          {trabajaEnAcervo({ id: 0, rol }) && !esUnoMismo && (
            <section className="inbal-dialogo__seccion">
              <h3>Acervo</h3>
              <p className="inbal-dialogo__nota">
                Un solo acervo: solo ve y trabaja las obras de ese acervo. Sin acervo no ve ninguna
                obra.
              </p>
              <div className="inbal-acervos" role="radiogroup" aria-label="Acervo">
                <label>
                  <input
                    type="radio"
                    name="acervo"
                    checked={!acervo}
                    onChange={() => setAcervo('')}
                  />
                  Sin asignar (no ve obras)
                </label>
                {opciones === null && (
                  <p className="inbal-dialogo__nota" role="status">
                    Cargando acervos…
                  </p>
                )}
                {opciones?.map((o) => (
                  <label key={o.value}>
                    <input
                      type="radio"
                      name="acervo"
                      checked={acervo === o.value}
                      onChange={() => setAcervo(o.value)}
                    />
                    {o.label}
                  </label>
                ))}
                <label>
                  <input
                    type="radio"
                    name="acervo"
                    checked={acervo === TODOS_LOS_ACERVOS}
                    onChange={() => setAcervo(TODOS_LOS_ACERVOS)}
                  />
                  Todos los acervos (solo casos excepcionales)
                </label>
              </div>
              {errores.acervo && <p className="inbal-campo__error">{errores.acervo}</p>}
            </section>
          )}

          {rol !== 'admin' && !esUnoMismo && (
            <section className="inbal-dialogo__seccion">
              <h3>Permisos adicionales</h3>
              <label className="inbal-interruptor">
                <input
                  type="checkbox"
                  role="switch"
                  checked={validaDerechos}
                  onChange={(e) => setValidaDerechos(e.target.checked)}
                />
                <span className="inbal-interruptor__pista" aria-hidden="true" />
                <span>
                  <b>Valida derechos de imagen</b>
                  <small>
                    Puede confirmar si una imagen se puede mostrar (libre o uso autorizado). Es
                    independiente de aprobar la ficha. El superadministrador ya lo tiene.
                  </small>
                </span>
              </label>
              <label className="inbal-interruptor">
                <input
                  type="checkbox"
                  role="switch"
                  checked={exportaExcel}
                  onChange={(e) => setExportaExcel(e.target.checked)}
                />
                <span className="inbal-interruptor__pista" aria-hidden="true" />
                <span>
                  <b>Puede exportar a Excel</b>
                  <small>
                    Descarga fichas de obra en Excel desde la galería, solo de las obras que puede
                    ver (su acervo, o todas si administra contenidos). El superadministrador ya lo
                    tiene.
                  </small>
                </span>
              </label>
            </section>
          )}

          <section className="inbal-dialogo__seccion">
            <h3>Contraseña</h3>
            {cambiarContrasena ? (
              <Campo
                id="usuario-contrasena"
                etiqueta={nuevo ? 'Contraseña inicial' : 'Nueva contraseña'}
                error={errores.password}
                ayuda={
                  <span className={password && !contrasenaCorta ? 'inbal-campo__ok' : undefined}>
                    {password.length}/{LARGO_MINIMO_CONTRASENA} caracteres como mínimo
                  </span>
                }
              >
                <div className="inbal-contrasena">
                  <input
                    id="usuario-contrasena"
                    type={verContrasena ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    className="inbal-contrasena__accion"
                    onClick={() => setVerContrasena((v) => !v)}
                  >
                    {verContrasena ? 'Ocultar' : 'Mostrar'}
                  </button>
                  <button
                    type="button"
                    className="inbal-contrasena__accion"
                    onClick={() => {
                      setPassword(generarContrasena())
                      setVerContrasena(true)
                    }}
                  >
                    Generar
                  </button>
                </div>
              </Campo>
            ) : (
              <button
                type="button"
                className="inbal-btn"
                onClick={() => setCambiarContrasena(true)}
              >
                Cambiar contraseña
              </button>
            )}
            {cambiarContrasena && (
              <p className="inbal-dialogo__nota">
                Compártela por un medio seguro; {nuevo ? 'la persona' : 'quien la use'} puede
                cambiarla al entrar.
              </p>
            )}
          </section>

          {!nuevo && (
            <section className="inbal-dialogo__seccion">
              <h3>Acceso</h3>
              <label className={`inbal-interruptor ${esUnoMismo ? 'inbal-interruptor--fijo' : ''}`}>
                <input
                  type="checkbox"
                  role="switch"
                  checked={activo}
                  disabled={esUnoMismo}
                  onChange={(e) => setActivo(e.target.checked)}
                />
                <span className="inbal-interruptor__pista" aria-hidden="true" />
                <span>
                  <b>Cuenta activa</b>
                  <small>
                    {esUnoMismo
                      ? 'No puedes desactivar tu propia cuenta.'
                      : 'Si la desactivas, ya no puede entrar y se cierran sus sesiones. Su historial se conserva.'}
                  </small>
                </span>
              </label>
              {errores.activo && <p className="inbal-campo__error">{errores.activo}</p>}
              {!esUnoMismo && (
                <div className="inbal-dialogo__fila">
                  <span>
                    <b>¿Falló la contraseña 5 veces?</b>
                    <small>La cuenta se bloquea 15 minutos. Puedes desbloquearla ahora.</small>
                  </span>
                  <button type="button" className="inbal-btn" onClick={desbloquear}>
                    Desbloquear
                  </button>
                </div>
              )}
            </section>
          )}
        </div>

        <footer className="inbal-dialogo__pie">
          {!nuevo && !esUnoMismo && (
            <div className="inbal-dialogo__borrar">
              {confirmarBorrado ? (
                <>
                  <span>Si ya editó obras no se podrá eliminar: desactívala.</span>
                  <button
                    type="button"
                    className="inbal-enlace inbal-enlace--peligro"
                    onClick={borrar}
                  >
                    Eliminar
                  </button>
                  <button
                    type="button"
                    className="inbal-enlace"
                    onClick={() => setConfirmarBorrado(false)}
                  >
                    No
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="inbal-enlace inbal-enlace--peligro"
                  onClick={() => setConfirmarBorrado(true)}
                >
                  Eliminar usuario
                </button>
              )}
            </div>
          )}
          <button type="button" className="inbal-btn" onClick={alCerrar}>
            Cancelar
          </button>
          <button type="submit" className="inbal-btn inbal-btn--primario" disabled={guardando}>
            {guardando ? 'Guardando…' : nuevo ? 'Crear usuario' : 'Guardar'}
          </button>
        </footer>
      </form>
    </div>,
    document.body,
  )
}

function Campo({
  id,
  etiqueta,
  ayuda,
  error,
  children,
}: {
  id: string
  etiqueta: string
  ayuda?: React.ReactNode
  error?: string
  children: React.ReactNode
}) {
  return (
    <div className={`inbal-campo ${error ? 'inbal-campo--error' : ''}`}>
      <label className="inbal-campo__etiqueta" htmlFor={id}>
        {etiqueta}
      </label>
      {children}
      {error ? (
        <span className="inbal-campo__error">{error}</span>
      ) : (
        ayuda && <span className="inbal-campo__ayuda">{ayuda}</span>
      )}
    </div>
  )
}
