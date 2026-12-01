import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_bitacora_accion" ADD VALUE 'importo';
  CREATE TABLE "importaciones" (
  	"id" uuid PRIMARY KEY NOT NULL,
  	"usuario" integer NOT NULL,
  	"usuario_nombre" text,
  	"archivo" text NOT NULL,
  	"hash" text,
  	"total" integer DEFAULT 0 NOT NULL,
  	"columnas" jsonb,
  	"estado" text DEFAULT 'validando' NOT NULL,
  	"resultado" jsonb,
  	"creado" timestamp with time zone DEFAULT now() NOT NULL,
  	"actualizado" timestamp with time zone DEFAULT now() NOT NULL,
  	"terminado" timestamp with time zone
  );
  
  CREATE TABLE "importaciones_filas" (
  	"importacion" uuid NOT NULL,
  	"fila" integer NOT NULL,
  	"sigropam" text,
  	"titulo" text,
  	"accion" text NOT NULL,
  	"obra" integer,
  	"escribir" jsonb,
  	"cambios" jsonb,
  	"errores" jsonb,
  	"avisos" jsonb,
  	"resultado" text,
  	"mensaje" text,
  	"intentos" integer DEFAULT 0 NOT NULL,
  	"actualizado" timestamp with time zone DEFAULT now() NOT NULL,
  	CONSTRAINT "importaciones_filas_importacion_fila_pk" PRIMARY KEY("importacion","fila")
  );
  
  ALTER TABLE "importaciones_filas" ADD CONSTRAINT "importaciones_filas_importacion_importaciones_id_fk" FOREIGN KEY ("importacion") REFERENCES "public"."importaciones"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "importaciones_usuario_idx" ON "importaciones" USING btree ("usuario");
  CREATE INDEX "importaciones_estado_idx" ON "importaciones" USING btree ("estado");
  CREATE INDEX "importaciones_filas_accion_idx" ON "importaciones_filas" USING btree ("importacion","accion");
  CREATE INDEX "importaciones_filas_sigropam_idx" ON "importaciones_filas" USING btree ("importacion","sigropam");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "importaciones" CASCADE;
  DROP TABLE "importaciones_filas" CASCADE;
  DELETE FROM "bitacora" WHERE "accion" = 'importo';
  ALTER TABLE "bitacora" ALTER COLUMN "accion" SET DATA TYPE text;
  DROP TYPE "public"."enum_bitacora_accion";
  CREATE TYPE "public"."enum_bitacora_accion" AS ENUM('creo', 'edito', 'publico', 'oculto', 'borro', 'envio', 'permisos');
  ALTER TABLE "bitacora" ALTER COLUMN "accion" SET DATA TYPE "public"."enum_bitacora_accion" USING "accion"::"public"."enum_bitacora_accion";`)
}
