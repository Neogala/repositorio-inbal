import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   DO $$ BEGIN CREATE TYPE "public"."enum_bitacora_accion" AS ENUM('creo', 'edito', 'publico', 'oculto', 'borro', 'envio'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  DO $$ BEGIN CREATE TYPE "public"."enum_bitacora_estado" AS ENUM('pendiente', 'aprobada', 'rechazada', 'retirada'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  CREATE TABLE IF NOT EXISTS "bitacora" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"accion" "enum_bitacora_accion" NOT NULL,
  	"estado" "enum_bitacora_estado",
  	"obra_id" integer,
  	"obra_titulo" varchar,
  	"sigropam" varchar,
  	"usuario_id" integer,
  	"usuario_nombre" varchar,
  	"resumen" varchar,
  	"cambios" jsonb,
  	"motivo" varchar,
  	"decidio_id" integer,
  	"decidio_nombre" varchar,
  	"decidio_en" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "bitacora_id" integer;
  DO $$ BEGIN ALTER TABLE "bitacora" ADD CONSTRAINT "bitacora_obra_id_obras_id_fk" FOREIGN KEY ("obra_id") REFERENCES "public"."obras"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  DO $$ BEGIN ALTER TABLE "bitacora" ADD CONSTRAINT "bitacora_usuario_id_users_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  DO $$ BEGIN ALTER TABLE "bitacora" ADD CONSTRAINT "bitacora_decidio_id_users_id_fk" FOREIGN KEY ("decidio_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  CREATE INDEX IF NOT EXISTS "bitacora_accion_idx" ON "bitacora" USING btree ("accion");
  CREATE INDEX IF NOT EXISTS "bitacora_estado_idx" ON "bitacora" USING btree ("estado");
  CREATE INDEX IF NOT EXISTS "bitacora_obra_idx" ON "bitacora" USING btree ("obra_id");
  CREATE INDEX IF NOT EXISTS "bitacora_usuario_idx" ON "bitacora" USING btree ("usuario_id");
  CREATE INDEX IF NOT EXISTS "bitacora_decidio_idx" ON "bitacora" USING btree ("decidio_id");
  CREATE INDEX IF NOT EXISTS "bitacora_updated_at_idx" ON "bitacora" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "bitacora_created_at_idx" ON "bitacora" USING btree ("created_at");
  DO $$ BEGIN ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_bitacora_fk" FOREIGN KEY ("bitacora_id") REFERENCES "public"."bitacora"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_bitacora_id_idx" ON "payload_locked_documents_rels" USING btree ("bitacora_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "bitacora" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "bitacora" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_bitacora_fk";
  
  DROP INDEX "payload_locked_documents_rels_bitacora_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "bitacora_id";
  DROP TYPE "public"."enum_bitacora_accion";
  DROP TYPE "public"."enum_bitacora_estado";`)
}
