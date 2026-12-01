import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// INBAL-327: exportar a Excel pasa a ser un permiso por usuario ("Puede exportar a Excel").
// Las cuentas que ya existen conservan lo que hacían quienes exportaban todo: se activa para
// superadministradores y administradores de contenidos; editores y responsables empiezan sin
// él y el superadministrador se los da. El superadministrador puede siempre, con o sin casilla.
export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "users" ADD COLUMN "exporta_excel" boolean DEFAULT false;
  UPDATE "users" SET "exporta_excel" = "rol" IN ('admin', 'contenidos');`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "users" DROP COLUMN "exporta_excel";`)
}
