import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_documentos_permisos_uso" AS ENUM('por-confirmar', 'dominio-publico', 'autorizado', 'consulta', 'restringido');
  CREATE TABLE "documentos" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"titulo" varchar NOT NULL,
  	"descripcion" varchar,
  	"permisos_uso" "enum_documentos_permisos_uso" DEFAULT 'por-confirmar',
  	"permisos_autorizado_por" varchar,
  	"permisos_fecha_autorizacion" timestamp(3) with time zone,
  	"permisos_vigencia" timestamp(3) with time zone,
  	"permisos_restricciones" varchar,
  	"prefix" varchar DEFAULT '',
  	"_objectkey" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"url" varchar,
  	"thumbnail_u_r_l" varchar,
  	"filename" varchar,
  	"mime_type" varchar,
  	"filesize" numeric,
  	"width" numeric,
  	"height" numeric,
  	"focal_x" numeric,
  	"focal_y" numeric
  );
  
  CREATE TABLE "documentos_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"obras_id" integer
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "documentos_id" integer;
  ALTER TABLE "documentos_rels" ADD CONSTRAINT "documentos_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."documentos"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "documentos_rels" ADD CONSTRAINT "documentos_rels_obras_fk" FOREIGN KEY ("obras_id") REFERENCES "public"."obras"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "documentos_updated_at_idx" ON "documentos" USING btree ("updated_at");
  CREATE INDEX "documentos_created_at_idx" ON "documentos" USING btree ("created_at");
  CREATE UNIQUE INDEX "documentos_filename_idx" ON "documentos" USING btree ("filename");
  CREATE INDEX "documentos_rels_order_idx" ON "documentos_rels" USING btree ("order");
  CREATE INDEX "documentos_rels_parent_idx" ON "documentos_rels" USING btree ("parent_id");
  CREATE INDEX "documentos_rels_path_idx" ON "documentos_rels" USING btree ("path");
  CREATE INDEX "documentos_rels_obras_id_idx" ON "documentos_rels" USING btree ("obras_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_documentos_fk" FOREIGN KEY ("documentos_id") REFERENCES "public"."documentos"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_documentos_id_idx" ON "payload_locked_documents_rels" USING btree ("documentos_id");
  -- Supabase: las tablas nuevas no se leen por su API pública (igual que cerrar_roles_publicos).
  REVOKE ALL ON TABLE "documentos", "documentos_rels" FROM PUBLIC;
  DO $$ BEGIN
    IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON TABLE "documentos", "documentos_rels" FROM anon; END IF;
    IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON TABLE "documentos", "documentos_rels" FROM authenticated; END IF;
  END $$;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "documentos" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "documentos_rels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "documentos" CASCADE;
  DROP TABLE "documentos_rels" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_documentos_fk";
  
  DROP INDEX "payload_locked_documents_rels_documentos_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "documentos_id";
  DROP TYPE "public"."enum_documentos_permisos_uso";`)
}
