import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  // ADD VALUE no se puede usar en la misma transacción (Postgres: "unsafe use of new value"),
  // y aquí "manual" pasa a ser el valor por omisión: se crea el tipo nuevo y se cambian las
  // columnas a él, todo dentro de la transacción de la migración (INBAL-317).
  await db.execute(sql`
  ALTER TYPE "public"."enum_obras_origen" RENAME TO "enum_obras_origen_anterior";
  CREATE TYPE "public"."enum_obras_origen" AS ENUM('manual', 'prototipo', 'excel', 'arca');
  ALTER TABLE "obras" ALTER COLUMN "origen" DROP DEFAULT;
  ALTER TABLE "obras" ALTER COLUMN "origen" SET DATA TYPE "public"."enum_obras_origen" USING "origen"::text::"public"."enum_obras_origen";
  ALTER TABLE "obras" ALTER COLUMN "origen" SET DEFAULT 'manual';
  DROP TYPE "public"."enum_obras_origen_anterior";
  ALTER TYPE "public"."enum__obras_v_version_origen" RENAME TO "enum__obras_v_version_origen_anterior";
  CREATE TYPE "public"."enum__obras_v_version_origen" AS ENUM('manual', 'prototipo', 'excel', 'arca');
  ALTER TABLE "_obras_v" ALTER COLUMN "version_origen" DROP DEFAULT;
  ALTER TABLE "_obras_v" ALTER COLUMN "version_origen" SET DATA TYPE "public"."enum__obras_v_version_origen" USING "version_origen"::text::"public"."enum__obras_v_version_origen";
  ALTER TABLE "_obras_v" ALTER COLUMN "version_origen" SET DEFAULT 'manual';
  DROP TYPE "public"."enum__obras_v_version_origen_anterior";`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "obras" ALTER COLUMN "origen" SET DATA TYPE text;
  ALTER TABLE "obras" ALTER COLUMN "origen" SET DEFAULT 'excel'::text;
  DROP TYPE "public"."enum_obras_origen";
  CREATE TYPE "public"."enum_obras_origen" AS ENUM('prototipo', 'excel', 'arca');
  ALTER TABLE "obras" ALTER COLUMN "origen" SET DEFAULT 'excel'::"public"."enum_obras_origen";
  ALTER TABLE "obras" ALTER COLUMN "origen" SET DATA TYPE "public"."enum_obras_origen" USING "origen"::"public"."enum_obras_origen";
  ALTER TABLE "_obras_v" ALTER COLUMN "version_origen" SET DATA TYPE text;
  ALTER TABLE "_obras_v" ALTER COLUMN "version_origen" SET DEFAULT 'excel'::text;
  DROP TYPE "public"."enum__obras_v_version_origen";
  CREATE TYPE "public"."enum__obras_v_version_origen" AS ENUM('prototipo', 'excel', 'arca');
  ALTER TABLE "_obras_v" ALTER COLUMN "version_origen" SET DEFAULT 'excel'::"public"."enum__obras_v_version_origen";
  ALTER TABLE "_obras_v" ALTER COLUMN "version_origen" SET DATA TYPE "public"."enum__obras_v_version_origen" USING "version_origen"::"public"."enum__obras_v_version_origen";`)
}
