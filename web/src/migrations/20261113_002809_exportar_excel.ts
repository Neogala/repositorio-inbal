import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// INBAL-327: la bitácora registra las exportaciones de fichas a Excel.
export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_bitacora_accion" ADD VALUE 'exportar';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   -- La acción nueva no existe en el tipo anterior: sus registros se quitan.
  DELETE FROM "bitacora" WHERE "accion" = 'exportar';
  ALTER TABLE "bitacora" ALTER COLUMN "accion" SET DATA TYPE text;
  DROP TYPE "public"."enum_bitacora_accion";
  CREATE TYPE "public"."enum_bitacora_accion" AS ENUM('creo', 'edito', 'publico', 'oculto', 'borro', 'papelera', 'restauro', 'envio', 'permisos', 'importo');
  ALTER TABLE "bitacora" ALTER COLUMN "accion" SET DATA TYPE "public"."enum_bitacora_accion" USING "accion"::"public"."enum_bitacora_accion";`)
}
