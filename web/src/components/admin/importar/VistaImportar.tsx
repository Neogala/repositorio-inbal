// Pantalla "Importar obras desde Excel" (INBAL-294), en /admin/importar-obras. Se entra desde
// el botón de Obras. Editor y responsable en su acervo; el superadministrador en todos.
import { DefaultTemplate } from '@payloadcms/next/templates'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'

import { cargaObras, esSuperadmin } from '../../../access/roles'
import { CargaExcel } from './CargaExcel'

export function VistaImportar({ initPageResult, params, searchParams }: AdminViewServerProps) {
  const { req, locale, permissions, visibleEntities } = initPageResult
  if (!req.user) redirect('/admin/login?redirect=%2Fadmin%2Fimportar-obras')
  return (
    <DefaultTemplate
      i18n={req.i18n}
      locale={locale}
      params={params}
      payload={req.payload}
      permissions={permissions}
      searchParams={searchParams}
      user={req.user}
      visibleEntities={visibleEntities}
    >
      {cargaObras(req.user) ? (
        <CargaExcel admin={esSuperadmin(req.user)} />
      ) : (
        <div className="inbal-vacio">
          <b>Sin permiso</b>
          <p>Tu usuario no puede cargar obras.</p>
        </div>
      )}
    </DefaultTemplate>
  )
}
