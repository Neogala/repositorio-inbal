import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "obras" ALTER COLUMN "museo" SET DATA TYPE varchar;
  ALTER TABLE "_obras_v" ALTER COLUMN "version_museo" SET DATA TYPE varchar;
  ALTER TABLE "acervos" ALTER COLUMN "clave_obras" SET DATA TYPE varchar;
  ALTER TABLE "acervos" ADD COLUMN IF NOT EXISTS "publicada" boolean DEFAULT true;
  CREATE UNIQUE INDEX IF NOT EXISTS "acervos_clave_obras_idx" ON "acervos" USING btree ("clave_obras");
  DROP TYPE IF EXISTS "public"."enum_obras_museo";
  DROP TYPE IF EXISTS "public"."enum__obras_v_version_museo";
  DROP TYPE IF EXISTS "public"."enum_acervos_clave_obras";`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_obras_museo" AS ENUM('MUNAL', 'MAM', 'MUNAE', 'MNSC', 'MPBA', 'MNARQ', 'MMDR', 'SAPS', 'MTAC', 'MCEDRFK', 'SPM', 'MACG', 'MACJ', 'CAPILLA', 'CENCROPAM', 'ICC', 'IAGO', 'MAMGP', 'MCDR', 'MCA', 'MJLC');
  CREATE TYPE "public"."enum__obras_v_version_museo" AS ENUM('MUNAL', 'MAM', 'MUNAE', 'MNSC', 'MPBA', 'MNARQ', 'MMDR', 'SAPS', 'MTAC', 'MCEDRFK', 'SPM', 'MACG', 'MACJ', 'CAPILLA', 'CENCROPAM', 'ICC', 'IAGO', 'MAMGP', 'MCDR', 'MCA', 'MJLC');
  CREATE TYPE "public"."enum_acervos_clave_obras" AS ENUM('MUNAL', 'MAM', 'MUNAE', 'MNSC', 'MPBA', 'MNARQ', 'MMDR', 'SAPS', 'MTAC', 'MCEDRFK', 'SPM', 'MACG', 'MACJ', 'CAPILLA', 'CENCROPAM', 'ICC', 'IAGO', 'MAMGP', 'MCDR', 'MCA', 'MJLC');
  DROP INDEX IF EXISTS "acervos_clave_obras_idx";
  ALTER TABLE "obras" ALTER COLUMN "museo" SET DATA TYPE "public"."enum_obras_museo" USING "museo"::"public"."enum_obras_museo";
  ALTER TABLE "_obras_v" ALTER COLUMN "version_museo" SET DATA TYPE "public"."enum__obras_v_version_museo" USING "version_museo"::"public"."enum__obras_v_version_museo";
  ALTER TABLE "acervos" ALTER COLUMN "clave_obras" SET DATA TYPE "public"."enum_acervos_clave_obras" USING "clave_obras"::"public"."enum_acervos_clave_obras";
  ALTER TABLE "acervos" DROP COLUMN IF EXISTS "publicada";`)
}
