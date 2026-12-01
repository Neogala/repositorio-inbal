import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_consultas_estado" AS ENUM('nueva', 'enviada', 'sin-envio', 'fallo', 'atendida');
  CREATE TABLE "consultas" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"estado" "enum_consultas_estado" DEFAULT 'nueva' NOT NULL,
  	"notas" varchar,
  	"nombre" varchar NOT NULL,
  	"correo" varchar NOT NULL,
  	"acervo_nombre" varchar,
  	"obra" varchar,
  	"mensaje" varchar NOT NULL,
  	"destino" varchar,
  	"error_envio" varchar,
  	"acervo" varchar,
  	"huella" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "acervos" ADD COLUMN "correo_contacto" varchar;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "consultas_id" integer;
  ALTER TABLE "sitio" ADD COLUMN "investigacion_contacto_privacidad" varchar DEFAULT 'Usaremos tu nombre y tu correo solo para responder esta consulta. El equipo del acervo puede escribirte para darle seguimiento.';
  CREATE INDEX "consultas_estado_idx" ON "consultas" USING btree ("estado");
  CREATE INDEX "consultas_acervo_idx" ON "consultas" USING btree ("acervo");
  CREATE INDEX "consultas_huella_idx" ON "consultas" USING btree ("huella");
  CREATE INDEX "consultas_updated_at_idx" ON "consultas" USING btree ("updated_at");
  CREATE INDEX "consultas_created_at_idx" ON "consultas" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_consultas_fk" FOREIGN KEY ("consultas_id") REFERENCES "public"."consultas"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_consultas_id_idx" ON "payload_locked_documents_rels" USING btree ("consultas_id");
  -- Supabase: las consultas traen nombres y correos de visitantes; no se leen por su API pública.
  REVOKE ALL ON TABLE "consultas" FROM PUBLIC;
  DO $$ BEGIN
    IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON TABLE "consultas" FROM anon; END IF;
    IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON TABLE "consultas" FROM authenticated; END IF;
  END $$;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "consultas" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "consultas" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_consultas_fk";
  
  DROP INDEX "payload_locked_documents_rels_consultas_id_idx";
  ALTER TABLE "acervos" DROP COLUMN "correo_contacto";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "consultas_id";
  ALTER TABLE "sitio" DROP COLUMN "investigacion_contacto_privacidad";
  DROP TYPE "public"."enum_consultas_estado";`)
}
