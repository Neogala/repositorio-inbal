import type { Access, FieldAccess, Where } from 'payload'

// Roles del panel (INBAL-292). El valor 'admin' se conserva para el superadministrador: así
// las cuentas que ya existían y los scripts (crear:admin) siguen igual.
//
// - editor: crea y modifica fichas e imágenes de SU acervo y las envía a revisión.
// - responsable: además revisa, devuelve o aprueba los datos de las obras de su acervo.
// - contenidos: publica u oculta obras aprobadas y administra portada, textos, acervos,
//   curadurías y audios. No edita fichas ni administra usuarios.
// - admin (superadministrador): usuarios, roles y acervos, bitácora, y puede intervenir en
//   todas las etapas; lo que hace queda a su nombre.
//
// Aparte del rol, la casilla validaDerechos permite confirmar los derechos de imagen y la
// casilla exportaExcel, exportar fichas a Excel (INBAL-327).
export type Rol = 'admin' | 'contenidos' | 'responsable' | 'editor'

export const ROLES: { valor: Rol; titulo: string; detalle: string }[] = [
  {
    valor: 'editor',
    titulo: 'Editor de acervo',
    detalle:
      'Crea y modifica fichas e imágenes de su acervo y las envía a revisión. No aprueba, publica, borra ni administra usuarios.',
  },
  {
    valor: 'responsable',
    titulo: 'Responsable de acervo',
    detalle:
      'Revisa, devuelve con observaciones o aprueba las fichas de su acervo. No aprueba sus propios cambios ni toca otros acervos.',
  },
  {
    valor: 'contenidos',
    titulo: 'Administrador de contenidos',
    detalle:
      'Publica u oculta obras aprobadas y administra portada, textos, acervos, curadurías y audios. No administra usuarios.',
  },
  {
    valor: 'admin',
    titulo: 'Superadministrador',
    detalle:
      'Usuarios, roles y acervos, bitácora y configuración. Puede intervenir en todas las etapas; todo queda a su nombre.',
  },
]

export const nombreDeRol = (rol: unknown): string =>
  ROLES.find((r) => r.valor === rol)?.titulo ?? 'Sin rol'

// Valor explícito de "todos los acervos" para un editor o responsable. Solo lo asigna el
// superadministrador; un usuario sin acervo no ve ninguna obra.
export const TODOS_LOS_ACERVOS = '*'

type ConRol = {
  id: number | string
  rol?: Rol | null
  acervo?: string | null
  validaDerechos?: boolean | null
  exportaExcel?: boolean | null
}

const comoUsuario = (user: unknown) => (user as ConRol | null) ?? null
const rolDe = (user: unknown) => comoUsuario(user)?.rol ?? null

export const esSuperadmin = (user: unknown): boolean => rolDe(user) === 'admin'

// Publica u oculta obras y administra el contenido del sitio.
export const gestionaContenidos = (user: unknown): boolean =>
  rolDe(user) === 'admin' || rolDe(user) === 'contenidos'

// Roles que trabajan dentro de un acervo: su alcance es el acervo asignado.
export const trabajaEnAcervo = (user: unknown): boolean =>
  rolDe(user) === 'editor' || rolDe(user) === 'responsable'

export const acervoDe = (user: unknown): string | null =>
  trabajaEnAcervo(user) ? comoUsuario(user)?.acervo || null : null

export const veTodosLosAcervos = (user: unknown): boolean =>
  gestionaContenidos(user) || acervoDe(user) === TODOS_LOS_ACERVOS

// La obra está dentro de lo que este usuario puede ver.
export const alcanzaAcervo = (user: unknown, museo?: string | null): boolean =>
  veTodosLosAcervos(user) || (Boolean(acervoDe(user)) && acervoDe(user) === (museo ?? ''))

// Puede crear o modificar la ficha de una obra de ese acervo.
export const editaAcervo = (user: unknown, museo?: string | null): boolean =>
  esSuperadmin(user) || (trabajaEnAcervo(user) && alcanzaAcervo(user, museo))

// Puede aprobar o devolver la ficha de una obra de ese acervo (si no la hizo él).
export const revisaAcervo = (user: unknown, museo?: string | null): boolean =>
  esSuperadmin(user) || (rolDe(user) === 'responsable' && alcanzaAcervo(user, museo))

// Carga de obras por Excel (INBAL-294): la usan quienes crean y modifican fichas, editor y
// responsable en su acervo y el superadministrador en todos. Contenidos no edita fichas.
export const cargaObras = (user: unknown): boolean =>
  esSuperadmin(user) || (trabajaEnAcervo(user) && Boolean(acervoDe(user)))

// Exportar fichas a Excel (INBAL-327). Es un permiso por usuario (casilla "Puede exportar a
// Excel", que solo cambia el superadministrador); el superadministrador siempre puede. Con la
// casilla, contenidos exporta todas las obras y editor y responsable solo las de su acervo (o
// todas si tienen "todos los acervos"); sin acervo, nada. El alcance de cada uno es el mismo
// acceso de lectura de Obras (obrasVisibles), que se vuelve a aplicar en cada lote.
export const exportaObras = (user: unknown): boolean =>
  esSuperadmin(user) ||
  (comoUsuario(user)?.exportaExcel === true &&
    (gestionaContenidos(user) || (trabajaEnAcervo(user) && Boolean(acervoDe(user)))))

export const validaDerechos = (user: unknown): boolean =>
  esSuperadmin(user) || comoUsuario(user)?.validaDerechos === true

// Filtro de obras para consultas hechas en el servidor sin pasar por el acceso de Payload:
// null es "todas", false es "ninguna".
export function filtroDeObras(user: unknown, campo = 'museo'): Where | null | false {
  if (!user) return false
  if (veTodosLosAcervos(user)) return null
  const acervo = acervoDe(user)
  return acervo ? { [campo]: { equals: acervo } } : false
}

const comoAcceso = (filtro: Where | null | false) => (filtro === null ? true : filtro)

export const soloSuperadmin: Access = ({ req: { user } }) => esSuperadmin(user)
export const soloContenidos: Access = ({ req: { user } }) => gestionaContenidos(user)

// El público solo ve obras publicadas; en el panel cada quien ve las de su alcance.
export const obrasVisibles: Access = ({ req: { user } }) =>
  user ? comoAcceso(filtroDeObras(user)) : { publicada: { equals: true } }

export const versionesVisibles: Access = ({ req: { user } }) =>
  user ? comoAcceso(filtroDeObras(user, 'version.museo')) : false

// Modificar: el acervo propio para editores y responsables; contenidos solo para publicar
// u ocultar (lo demás lo frena el hook de permisos de Obras).
export const obrasModificables: Access = ({ req: { user } }) => {
  if (!user) return false
  if (gestionaContenidos(user)) return true
  return trabajaEnAcervo(user) ? comoAcceso(filtroDeObras(user)) : false
}

export const crearEnSuAcervo: Access = ({ req: { user }, data }) =>
  Boolean(user) &&
  (esSuperadmin(user) || trabajaEnAcervo(user)) &&
  (data?.museo ? editaAcervo(user, data.museo) : Boolean(acervoDe(user)) || esSuperadmin(user))

export const conSesion: Access = ({ req: { user } }) => Boolean(user)

// El superadministrador ve y edita a todos; cada quien puede ver y editar su propio usuario.
export const superadminOPropio: Access = ({ req: { user } }) => {
  if (!user) return false
  if (esSuperadmin(user)) return true
  return { id: { equals: user.id } }
}

export const campoSoloSuperadmin: FieldAccess = ({ req: { user } }) => esSuperadmin(user)
