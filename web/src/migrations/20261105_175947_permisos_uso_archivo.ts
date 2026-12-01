import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_media_permisos_uso" AS ENUM('por-confirmar', 'dominio-publico', 'autorizado', 'consulta', 'restringido');
  CREATE TYPE "public"."enum_audios_permisos_uso" AS ENUM('por-confirmar', 'dominio-publico', 'autorizado', 'consulta', 'restringido');
  ALTER TABLE "media" ADD COLUMN "permisos_uso" "enum_media_permisos_uso" DEFAULT 'por-confirmar';
  ALTER TABLE "media" ADD COLUMN "permisos_autorizado_por" varchar;
  ALTER TABLE "media" ADD COLUMN "permisos_fecha_autorizacion" timestamp(3) with time zone;
  ALTER TABLE "media" ADD COLUMN "permisos_vigencia" timestamp(3) with time zone;
  ALTER TABLE "media" ADD COLUMN "permisos_restricciones" varchar;
  ALTER TABLE "audios" ADD COLUMN "permisos_uso" "enum_audios_permisos_uso" DEFAULT 'por-confirmar';
  ALTER TABLE "audios" ADD COLUMN "permisos_autorizado_por" varchar;
  ALTER TABLE "audios" ADD COLUMN "permisos_fecha_autorizacion" timestamp(3) with time zone;
  ALTER TABLE "audios" ADD COLUMN "permisos_vigencia" timestamp(3) with time zone;
  ALTER TABLE "audios" ADD COLUMN "permisos_restricciones" varchar;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "media" DROP COLUMN "permisos_uso";
  ALTER TABLE "media" DROP COLUMN "permisos_autorizado_por";
  ALTER TABLE "media" DROP COLUMN "permisos_fecha_autorizacion";
  ALTER TABLE "media" DROP COLUMN "permisos_vigencia";
  ALTER TABLE "media" DROP COLUMN "permisos_restricciones";
  ALTER TABLE "audios" DROP COLUMN "permisos_uso";
  ALTER TABLE "audios" DROP COLUMN "permisos_autorizado_por";
  ALTER TABLE "audios" DROP COLUMN "permisos_fecha_autorizacion";
  ALTER TABLE "audios" DROP COLUMN "permisos_vigencia";
  ALTER TABLE "audios" DROP COLUMN "permisos_restricciones";
  DROP TYPE "public"."enum_media_permisos_uso";
  DROP TYPE "public"."enum_audios_permisos_uso";`)
}
