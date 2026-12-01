import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "obras" ALTER COLUMN "sigropam" DROP NOT NULL;
  ALTER TABLE "_obras_v" ALTER COLUMN "version_sigropam" DROP NOT NULL;
  ALTER TABLE "obras" ADD COLUMN "sin_sigropam" boolean DEFAULT false;
  ALTER TABLE "obras" ADD COLUMN "clave_publica" varchar;
  ALTER TABLE "_obras_v" ADD COLUMN "version_sin_sigropam" boolean DEFAULT false;
  ALTER TABLE "_obras_v" ADD COLUMN "version_clave_publica" varchar;
  -- INBAL-330: hasta hoy todas las obras tienen No. SIGROPAM, que es su clave pública.
  UPDATE "obras" SET "clave_publica" = "sigropam" WHERE "clave_publica" IS NULL;
  UPDATE "_obras_v" SET "version_clave_publica" = "version_sigropam" WHERE "version_clave_publica" IS NULL;
  CREATE UNIQUE INDEX "obras_clave_publica_idx" ON "obras" USING btree ("clave_publica");
  CREATE INDEX "_obras_v_version_version_clave_publica_idx" ON "_obras_v" USING btree ("version_clave_publica");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  // Sin la casilla no puede haber obras sin No. SIGROPAM: si ya se capturó alguna, la
  // migración se detiene antes de cambiar nada (hay que asignarles su número o borrarlas).
  await db.execute(sql`
  DO $$
  BEGIN
    IF EXISTS (SELECT 1 FROM "obras" WHERE "sigropam" IS NULL)
       OR EXISTS (SELECT 1 FROM "_obras_v" WHERE "version_sigropam" IS NULL) THEN
      RAISE EXCEPTION 'Hay obras (o versiones) sin No. SIGROPAM: asígnales uno o bórralas antes de deshacer esta migración.';
    END IF;
  END $$;`)
  await db.execute(sql`
   DROP INDEX "obras_clave_publica_idx";
  DROP INDEX "_obras_v_version_version_clave_publica_idx";
  ALTER TABLE "obras" ALTER COLUMN "sigropam" SET NOT NULL;
  ALTER TABLE "_obras_v" ALTER COLUMN "version_sigropam" SET NOT NULL;
  ALTER TABLE "obras" DROP COLUMN "sin_sigropam";
  ALTER TABLE "obras" DROP COLUMN "clave_publica";
  ALTER TABLE "_obras_v" DROP COLUMN "version_sin_sigropam";
  ALTER TABLE "_obras_v" DROP COLUMN "version_clave_publica";`)
}
