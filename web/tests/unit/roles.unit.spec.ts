import type { AccessArgs, FieldAccessArgs } from 'payload'
import { describe, expect, it } from 'vitest'

import {
  acervoDe,
  alcanzaAcervo,
  campoSoloSuperadmin,
  conSesion,
  crearEnSuAcervo,
  editaAcervo,
  esSuperadmin,
  exportaObras,
  filtroDeObras,
  gestionaContenidos,
  nombreDeRol,
  obrasModificables,
  obrasVisibles,
  revisaAcervo,
  soloContenidos,
  soloSuperadmin,
  superadminOPropio,
  TODOS_LOS_ACERVOS,
  validaDerechos,
  versionesVisibles,
} from '@/access/roles'

type Usuario = {
  id: number | string
  rol?: 'admin' | 'contenidos' | 'responsable' | 'editor' | null
  acervo?: string | null
  validaDerechos?: boolean
  exportaExcel?: boolean
  activo?: boolean
}

const superadmin: Usuario = { id: 1, rol: 'admin' }
const contenidos: Usuario = { id: 2, rol: 'contenidos' }
const responsable: Usuario = { id: 3, rol: 'responsable', acervo: 'MAM' }
const editor: Usuario = { id: 7, rol: 'editor', acervo: 'MAM' }
const sinAcervo: Usuario = { id: 8, rol: 'editor', acervo: null }
const responsableSinAcervo: Usuario = { id: 9, rol: 'responsable' }
const todos: Usuario = { id: 10, rol: 'editor', acervo: TODOS_LOS_ACERVOS }

// Las reglas solo leen req.user; el resto de los argumentos de Payload no importa aquí.
const args = (user: Usuario | null, data?: unknown) =>
  ({ req: { user }, data }) as unknown as AccessArgs
const argsCampo = (user: Usuario | null) => ({ req: { user } }) as unknown as FieldAccessArgs

describe('roles', () => {
  it('reconoce cada rol y nada más', () => {
    expect(esSuperadmin(superadmin)).toBe(true)
    for (const u of [contenidos, responsable, editor, null, undefined, { id: 2 }, 'admin']) {
      expect(esSuperadmin(u)).toBe(false)
    }
    expect(esSuperadmin({ id: 2, rol: 'ADMIN' })).toBe(false)
    expect(gestionaContenidos(superadmin)).toBe(true)
    expect(gestionaContenidos(contenidos)).toBe(true)
    expect(gestionaContenidos(responsable)).toBe(false)
    expect(gestionaContenidos(editor)).toBe(false)
  })

  it('nombra los roles en español', () => {
    expect(nombreDeRol('admin')).toBe('Superadministrador')
    expect(nombreDeRol('contenidos')).toBe('Administrador de contenidos')
    expect(nombreDeRol('responsable')).toBe('Responsable de acervo')
    expect(nombreDeRol('editor')).toBe('Editor de acervo')
    expect(nombreDeRol(null)).toBe('Sin rol')
  })
})

describe('soloSuperadmin, soloContenidos y campoSoloSuperadmin', () => {
  it('usuarios, roles y bitácora: solo el superadministrador', () => {
    expect(soloSuperadmin(args(superadmin))).toBe(true)
    expect(campoSoloSuperadmin(argsCampo(superadmin))).toBe(true)
    for (const u of [contenidos, responsable, editor, null]) {
      expect(soloSuperadmin(args(u))).toBe(false)
      expect(campoSoloSuperadmin(argsCampo(u))).toBe(false)
    }
  })

  it('portada, textos, acervos, curadurías y audios: contenidos y superadministrador', () => {
    expect(soloContenidos(args(superadmin))).toBe(true)
    expect(soloContenidos(args(contenidos))).toBe(true)
    for (const u of [responsable, editor, null]) expect(soloContenidos(args(u))).toBe(false)
  })

  it('una cuenta desactivada conserva su rol: la frena el login, no estas reglas', () => {
    expect(soloSuperadmin(args({ ...superadmin, activo: false }))).toBe(true)
    expect(soloSuperadmin(args({ ...editor, activo: false }))).toBe(false)
  })
})

describe('conSesion', () => {
  it('pide cualquier sesión, sin importar el rol', () => {
    expect(conSesion(args(superadmin))).toBe(true)
    expect(conSesion(args(editor))).toBe(true)
    expect(conSesion(args({ id: 3 }))).toBe(true)
    expect(conSesion(args(null))).toBe(false)
  })
})

describe('superadminOPropio', () => {
  it('el superadministrador ve a todos; los demás solo a sí mismos', () => {
    expect(superadminOPropio(args(superadmin))).toBe(true)
    expect(superadminOPropio(args(contenidos))).toEqual({ id: { equals: 2 } })
    expect(superadminOPropio(args(editor))).toEqual({ id: { equals: 7 } })
    expect(superadminOPropio(args({ id: 9 }))).toEqual({ id: { equals: 9 } })
    expect(superadminOPropio(args(null))).toBe(false)
  })
})

describe('alcance por acervo', () => {
  it('editor y responsable solo alcanzan su acervo', () => {
    expect(alcanzaAcervo(editor, 'MAM')).toBe(true)
    expect(alcanzaAcervo(editor, 'MUNAL')).toBe(false)
    expect(alcanzaAcervo(editor, null)).toBe(false)
    expect(alcanzaAcervo(responsable, 'MAM')).toBe(true)
    expect(alcanzaAcervo(responsable, 'MUNAL')).toBe(false)
  })

  it('sin acervo no alcanza ninguno: ya no es "todos"', () => {
    expect(acervoDe(sinAcervo)).toBeNull()
    for (const museo of ['MAM', 'MUNAL', '', null]) {
      expect(alcanzaAcervo(sinAcervo, museo)).toBe(false)
      expect(editaAcervo(sinAcervo, museo)).toBe(false)
      expect(revisaAcervo(responsableSinAcervo, museo)).toBe(false)
    }
  })

  it('"todos los acervos" solo cuando se asigna a propósito', () => {
    expect(alcanzaAcervo(todos, 'MUNAL')).toBe(true)
    expect(editaAcervo(todos, 'MUNAL')).toBe(true)
  })

  it('contenidos y superadministrador ven todos sin acervo asignado', () => {
    expect(alcanzaAcervo(contenidos, 'MUNAL')).toBe(true)
    expect(alcanzaAcervo(superadmin, 'MUNAL')).toBe(true)
    // Un acervo guardado por error en estos roles no cuenta.
    expect(acervoDe({ ...contenidos, acervo: 'MAM' })).toBeNull()
  })

  it('editar la ficha: editor, responsable (su acervo) y superadministrador; no contenidos', () => {
    expect(editaAcervo(editor, 'MAM')).toBe(true)
    expect(editaAcervo(responsable, 'MAM')).toBe(true)
    expect(editaAcervo(superadmin, 'MUNAL')).toBe(true)
    expect(editaAcervo(contenidos, 'MAM')).toBe(false)
  })

  it('aprobar o devolver: el responsable de ese acervo y el superadministrador', () => {
    expect(revisaAcervo(responsable, 'MAM')).toBe(true)
    expect(revisaAcervo(responsable, 'MUNAL')).toBe(false)
    expect(revisaAcervo(superadmin, 'MUNAL')).toBe(true)
    expect(revisaAcervo(editor, 'MAM')).toBe(false)
    expect(revisaAcervo(contenidos, 'MAM')).toBe(false)
  })

  it('exportar a Excel: permiso por usuario; el superadministrador siempre', () => {
    const con = (u: Usuario) => ({ ...u, exportaExcel: true })
    expect(exportaObras(superadmin)).toBe(true)
    expect(exportaObras({ ...superadmin, exportaExcel: false })).toBe(true)
    // Sin la casilla nadie más exporta, aunque su rol tenga alcance.
    for (const u of [contenidos, editor, responsable, todos]) {
      expect(exportaObras(u)).toBe(false)
      expect(exportaObras({ ...u, exportaExcel: false })).toBe(false)
      expect(exportaObras(con(u))).toBe(true)
    }
    // Con la casilla pero sin acervo, sin rol o sin sesión, tampoco.
    for (const u of [sinAcervo, responsableSinAcervo, { id: 11 }])
      expect(exportaObras(con(u))).toBe(false)
    expect(exportaObras(null)).toBe(false)
  })

  it('validar derechos es un permiso aparte del rol', () => {
    expect(validaDerechos(editor)).toBe(false)
    expect(validaDerechos({ ...editor, validaDerechos: true })).toBe(true)
    expect(validaDerechos({ ...contenidos, validaDerechos: true })).toBe(true)
    expect(validaDerechos(responsable)).toBe(false)
    expect(validaDerechos(superadmin)).toBe(true)
  })
})

describe('acceso a obras', () => {
  it('leer: el público lo publicado; en el panel cada quien su acervo', () => {
    expect(obrasVisibles(args(null))).toEqual({ publicada: { equals: true } })
    expect(obrasVisibles(args(superadmin))).toBe(true)
    expect(obrasVisibles(args(contenidos))).toBe(true)
    expect(obrasVisibles(args(editor))).toEqual({ museo: { equals: 'MAM' } })
    expect(obrasVisibles(args(responsable))).toEqual({ museo: { equals: 'MAM' } })
    expect(obrasVisibles(args(todos))).toBe(true)
    expect(obrasVisibles(args(sinAcervo))).toBe(false)
    expect(obrasVisibles(args({ id: 11 }))).toBe(false)
  })

  it('el historial sigue el mismo alcance', () => {
    expect(versionesVisibles(args(null))).toBe(false)
    expect(versionesVisibles(args(editor))).toEqual({ 'version.museo': { equals: 'MAM' } })
    expect(versionesVisibles(args(sinAcervo))).toBe(false)
    expect(versionesVisibles(args(contenidos))).toBe(true)
  })

  it('modificar: su acervo; contenidos pasa (sus límites los pone el hook)', () => {
    expect(obrasModificables(args(editor))).toEqual({ museo: { equals: 'MAM' } })
    expect(obrasModificables(args(sinAcervo))).toBe(false)
    expect(obrasModificables(args(contenidos))).toBe(true)
    expect(obrasModificables(args(superadmin))).toBe(true)
    expect(obrasModificables(args(null))).toBe(false)
  })

  it('crear: solo en su acervo; contenidos no crea fichas', () => {
    expect(crearEnSuAcervo(args(editor, { museo: 'MAM' }))).toBe(true)
    expect(crearEnSuAcervo(args(editor, { museo: 'MUNAL' }))).toBe(false)
    expect(crearEnSuAcervo(args(editor, undefined))).toBe(true)
    expect(crearEnSuAcervo(args(sinAcervo, undefined))).toBe(false)
    expect(crearEnSuAcervo(args(sinAcervo, { museo: 'MAM' }))).toBe(false)
    expect(crearEnSuAcervo(args(contenidos, { museo: 'MAM' }))).toBe(false)
    expect(crearEnSuAcervo(args(superadmin, { museo: 'MUNAL' }))).toBe(true)
    expect(crearEnSuAcervo(args(null, { museo: 'MAM' }))).toBe(false)
  })

  it('filtro para consultas del servidor', () => {
    expect(filtroDeObras(superadmin)).toBeNull()
    expect(filtroDeObras(editor)).toEqual({ museo: { equals: 'MAM' } })
    expect(filtroDeObras(sinAcervo)).toBe(false)
    expect(filtroDeObras(null)).toBe(false)
  })
})
