import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// INBAL-292: roles por acervo. Generada con migrate:create y ajustada a mano para no perder
// datos:
// - users.acervo (uno solo) se llena con el PRIMER acervo que cada editor tenía en
//   users_texts antes de borrar esa tabla. Los administradores ('admin') siguen igual y ahora
//   son superadministradores. Un editor sin acervos (antes veía todo) queda sin acervo: no ve
//   obras hasta que el superadministrador le asigne uno. El aviso en el log dice cuántos son.
// - enum_users_rol suma 'responsable' y 'contenidos' (se reconstruye por texto, como lo
//   genera Payload; 'admin' y 'editor' se conservan).
// - obras.revision_autores, users.valida_derechos, bitacora.cuenta y la acción 'permisos'.
export async function up({ db, payload }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TYPE "public"."enum_bitacora_accion" ADD VALUE 'permisos';
  ALTER TABLE "users" ADD COLUMN "acervo" varchar;
  ALTER TABLE "users" ADD COLUMN "valida_derechos" boolean DEFAULT false;
  UPDATE "users" u SET "acervo" = t."text"
    FROM (
      SELECT DISTINCT ON ("parent_id") "parent_id", "text"
      FROM "users_texts"
      WHERE "path" = 'acervos' AND coalesce("text", '') <> ''
      ORDER BY "parent_id", "order"
    ) t
    WHERE t."parent_id" = u."id" AND u."rol" = 'editor';`)

  const { rows } = await db.execute(sql`
  SELECT
    (SELECT count(*) FROM "users" WHERE "rol" = 'editor' AND "acervo" IS NULL)::int AS "sinAcervo",
    (SELECT count(*) FROM (
      SELECT "parent_id" FROM "users_texts" WHERE "path" = 'acervos'
      GROUP BY "parent_id" HAVING count(*) > 1
    ) v)::int AS "variosAcervos";`)
  const { sinAcervo, variosAcervos } = (rows[0] ?? {}) as Record<string, number>
  payload.logger.info(
    `roles_acervo: ${sinAcervo ?? 0} editor(es) quedan sin acervo y no verán obras hasta que se les asigne uno; ${variosAcervos ?? 0} tenían varios y conservan solo el primero.`,
  )

  await db.execute(sql`
  ALTER TABLE "users_texts" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "users_texts" CASCADE;
  ALTER TABLE "users" ALTER COLUMN "rol" SET DATA TYPE text;
  ALTER TABLE "users" ALTER COLUMN "rol" SET DEFAULT 'editor'::text;
  DROP TYPE "public"."enum_users_rol";
  CREATE TYPE "public"."enum_users_rol" AS ENUM('editor', 'responsable', 'contenidos', 'admin');
  ALTER TABLE "users" ALTER COLUMN "rol" SET DEFAULT 'editor'::"public"."enum_users_rol";
  ALTER TABLE "users" ALTER COLUMN "rol" SET DATA TYPE "public"."enum_users_rol" USING "rol"::"public"."enum_users_rol";
  ALTER TABLE "obras" ADD COLUMN "revision_autores" jsonb;
  ALTER TABLE "_obras_v" ADD COLUMN "version_revision_autores" jsonb;
  ALTER TABLE "bitacora" ADD COLUMN "cuenta" varchar;
  CREATE INDEX "users_acervo_idx" ON "users" USING btree ("acervo");`)
}

// De regreso: responsables y administradores de contenidos vuelven a ser editores (el rol
// con menos permisos de antes), el acervo vuelve a users_texts y se borran los registros de
// cambios de permisos, que el tipo anterior no admite.
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "users_texts" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"text" varchar
  );

  INSERT INTO "users_texts" ("order", "parent_id", "path", "text")
    SELECT 1, "id", 'acervos', "acervo" FROM "users"
    WHERE "acervo" IS NOT NULL AND "acervo" <> '*' AND "rol" <> 'admin';
  ALTER TABLE "users" ALTER COLUMN "rol" SET DATA TYPE text;
  UPDATE "users" SET "rol" = 'editor' WHERE "rol" IN ('responsable', 'contenidos');
  ALTER TABLE "users" ALTER COLUMN "rol" SET DEFAULT 'editor'::text;
  DROP TYPE "public"."enum_users_rol";
  CREATE TYPE "public"."enum_users_rol" AS ENUM('admin', 'editor');
  ALTER TABLE "users" ALTER COLUMN "rol" SET DEFAULT 'editor'::"public"."enum_users_rol";
  ALTER TABLE "users" ALTER COLUMN "rol" SET DATA TYPE "public"."enum_users_rol" USING "rol"::"public"."enum_users_rol";
  DELETE FROM "bitacora" WHERE "accion" = 'permisos';
  ALTER TABLE "bitacora" ALTER COLUMN "accion" SET DATA TYPE text;
  DROP TYPE "public"."enum_bitacora_accion";
  CREATE TYPE "public"."enum_bitacora_accion" AS ENUM('creo', 'edito', 'publico', 'oculto', 'borro', 'envio');
  ALTER TABLE "bitacora" ALTER COLUMN "accion" SET DATA TYPE "public"."enum_bitacora_accion" USING "accion"::"public"."enum_bitacora_accion";
  DROP INDEX "users_acervo_idx";
  ALTER TABLE "users_texts" ADD CONSTRAINT "users_texts_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "users_texts_order_parent" ON "users_texts" USING btree ("order","parent_id");
  ALTER TABLE "obras" DROP COLUMN "revision_autores";
  ALTER TABLE "_obras_v" DROP COLUMN "version_revision_autores";
  ALTER TABLE "users" DROP COLUMN "acervo";
  ALTER TABLE "users" DROP COLUMN "valida_derechos";
  ALTER TABLE "bitacora" DROP COLUMN "cuenta";`)
}
