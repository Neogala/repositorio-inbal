import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "autores_variantes" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"texto" varchar NOT NULL
  );
  
  CREATE TABLE "autores" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"nombre" varchar NOT NULL,
  	"clave" varchar NOT NULL,
  	"vida" varchar,
  	"activo" boolean DEFAULT true,
  	"unificar_con_id" integer,
  	"nombre_normal" varchar,
  	"busqueda" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "tecnicas_variantes" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"texto" varchar NOT NULL
  );
  
  CREATE TABLE "tecnicas" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"nombre" varchar NOT NULL,
  	"clave" varchar NOT NULL,
  	"activo" boolean DEFAULT true,
  	"unificar_con_id" integer,
  	"nombre_normal" varchar,
  	"busqueda" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "disciplinas_variantes" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"texto" varchar NOT NULL
  );
  
  CREATE TABLE "disciplinas" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"nombre" varchar NOT NULL,
  	"clave" varchar NOT NULL,
  	"activo" boolean DEFAULT true,
  	"unificar_con_id" integer,
  	"nombre_normal" varchar,
  	"busqueda" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "periodos_variantes" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"texto" varchar NOT NULL
  );
  
  CREATE TABLE "periodos" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"nombre" varchar NOT NULL,
  	"clave" varchar NOT NULL,
  	"orden" numeric,
  	"descripcion" varchar,
  	"activo" boolean DEFAULT true,
  	"unificar_con_id" integer,
  	"nombre_normal" varchar,
  	"busqueda" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "obras" ALTER COLUMN "autor" DROP NOT NULL;
  ALTER TABLE "obras" ALTER COLUMN "periodo" SET DATA TYPE varchar;
  ALTER TABLE "_obras_v" ALTER COLUMN "version_autor" DROP NOT NULL;
  ALTER TABLE "_obras_v" ALTER COLUMN "version_periodo" SET DATA TYPE varchar;
  ALTER TABLE "obras" ADD COLUMN "autor_cat_id" integer;
  ALTER TABLE "obras" ADD COLUMN "periodo_cat_id" integer;
  ALTER TABLE "obras" ADD COLUMN "tecnica_cat_id" integer;
  ALTER TABLE "obras" ADD COLUMN "disciplina_cat_id" integer;
  ALTER TABLE "_obras_v" ADD COLUMN "version_autor_cat_id" integer;
  ALTER TABLE "_obras_v" ADD COLUMN "version_periodo_cat_id" integer;
  ALTER TABLE "_obras_v" ADD COLUMN "version_tecnica_cat_id" integer;
  ALTER TABLE "_obras_v" ADD COLUMN "version_disciplina_cat_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "autores_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "tecnicas_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "disciplinas_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "periodos_id" integer;
  ALTER TABLE "autores_variantes" ADD CONSTRAINT "autores_variantes_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."autores"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "autores" ADD CONSTRAINT "autores_unificar_con_id_autores_id_fk" FOREIGN KEY ("unificar_con_id") REFERENCES "public"."autores"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "tecnicas_variantes" ADD CONSTRAINT "tecnicas_variantes_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."tecnicas"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "tecnicas" ADD CONSTRAINT "tecnicas_unificar_con_id_tecnicas_id_fk" FOREIGN KEY ("unificar_con_id") REFERENCES "public"."tecnicas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "disciplinas_variantes" ADD CONSTRAINT "disciplinas_variantes_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."disciplinas"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "disciplinas" ADD CONSTRAINT "disciplinas_unificar_con_id_disciplinas_id_fk" FOREIGN KEY ("unificar_con_id") REFERENCES "public"."disciplinas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "periodos_variantes" ADD CONSTRAINT "periodos_variantes_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."periodos"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "periodos" ADD CONSTRAINT "periodos_unificar_con_id_periodos_id_fk" FOREIGN KEY ("unificar_con_id") REFERENCES "public"."periodos"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "autores_variantes_order_idx" ON "autores_variantes" USING btree ("_order");
  CREATE INDEX "autores_variantes_parent_id_idx" ON "autores_variantes" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "autores_clave_idx" ON "autores" USING btree ("clave");
  CREATE INDEX "autores_activo_idx" ON "autores" USING btree ("activo");
  CREATE INDEX "autores_unificar_con_idx" ON "autores" USING btree ("unificar_con_id");
  CREATE INDEX "autores_nombre_normal_idx" ON "autores" USING btree ("nombre_normal");
  CREATE INDEX "autores_updated_at_idx" ON "autores" USING btree ("updated_at");
  CREATE INDEX "autores_created_at_idx" ON "autores" USING btree ("created_at");
  CREATE INDEX "tecnicas_variantes_order_idx" ON "tecnicas_variantes" USING btree ("_order");
  CREATE INDEX "tecnicas_variantes_parent_id_idx" ON "tecnicas_variantes" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "tecnicas_clave_idx" ON "tecnicas" USING btree ("clave");
  CREATE INDEX "tecnicas_activo_idx" ON "tecnicas" USING btree ("activo");
  CREATE INDEX "tecnicas_unificar_con_idx" ON "tecnicas" USING btree ("unificar_con_id");
  CREATE INDEX "tecnicas_nombre_normal_idx" ON "tecnicas" USING btree ("nombre_normal");
  CREATE INDEX "tecnicas_updated_at_idx" ON "tecnicas" USING btree ("updated_at");
  CREATE INDEX "tecnicas_created_at_idx" ON "tecnicas" USING btree ("created_at");
  CREATE INDEX "disciplinas_variantes_order_idx" ON "disciplinas_variantes" USING btree ("_order");
  CREATE INDEX "disciplinas_variantes_parent_id_idx" ON "disciplinas_variantes" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "disciplinas_clave_idx" ON "disciplinas" USING btree ("clave");
  CREATE INDEX "disciplinas_activo_idx" ON "disciplinas" USING btree ("activo");
  CREATE INDEX "disciplinas_unificar_con_idx" ON "disciplinas" USING btree ("unificar_con_id");
  CREATE INDEX "disciplinas_nombre_normal_idx" ON "disciplinas" USING btree ("nombre_normal");
  CREATE INDEX "disciplinas_updated_at_idx" ON "disciplinas" USING btree ("updated_at");
  CREATE INDEX "disciplinas_created_at_idx" ON "disciplinas" USING btree ("created_at");
  CREATE INDEX "periodos_variantes_order_idx" ON "periodos_variantes" USING btree ("_order");
  CREATE INDEX "periodos_variantes_parent_id_idx" ON "periodos_variantes" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "periodos_clave_idx" ON "periodos" USING btree ("clave");
  CREATE INDEX "periodos_orden_idx" ON "periodos" USING btree ("orden");
  CREATE INDEX "periodos_activo_idx" ON "periodos" USING btree ("activo");
  CREATE INDEX "periodos_unificar_con_idx" ON "periodos" USING btree ("unificar_con_id");
  CREATE INDEX "periodos_nombre_normal_idx" ON "periodos" USING btree ("nombre_normal");
  CREATE INDEX "periodos_updated_at_idx" ON "periodos" USING btree ("updated_at");
  CREATE INDEX "periodos_created_at_idx" ON "periodos" USING btree ("created_at");
  ALTER TABLE "obras" ADD CONSTRAINT "obras_autor_cat_id_autores_id_fk" FOREIGN KEY ("autor_cat_id") REFERENCES "public"."autores"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "obras" ADD CONSTRAINT "obras_periodo_cat_id_periodos_id_fk" FOREIGN KEY ("periodo_cat_id") REFERENCES "public"."periodos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "obras" ADD CONSTRAINT "obras_tecnica_cat_id_tecnicas_id_fk" FOREIGN KEY ("tecnica_cat_id") REFERENCES "public"."tecnicas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "obras" ADD CONSTRAINT "obras_disciplina_cat_id_disciplinas_id_fk" FOREIGN KEY ("disciplina_cat_id") REFERENCES "public"."disciplinas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_obras_v" ADD CONSTRAINT "_obras_v_version_autor_cat_id_autores_id_fk" FOREIGN KEY ("version_autor_cat_id") REFERENCES "public"."autores"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_obras_v" ADD CONSTRAINT "_obras_v_version_periodo_cat_id_periodos_id_fk" FOREIGN KEY ("version_periodo_cat_id") REFERENCES "public"."periodos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_obras_v" ADD CONSTRAINT "_obras_v_version_tecnica_cat_id_tecnicas_id_fk" FOREIGN KEY ("version_tecnica_cat_id") REFERENCES "public"."tecnicas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_obras_v" ADD CONSTRAINT "_obras_v_version_disciplina_cat_id_disciplinas_id_fk" FOREIGN KEY ("version_disciplina_cat_id") REFERENCES "public"."disciplinas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_autores_fk" FOREIGN KEY ("autores_id") REFERENCES "public"."autores"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_tecnicas_fk" FOREIGN KEY ("tecnicas_id") REFERENCES "public"."tecnicas"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_disciplinas_fk" FOREIGN KEY ("disciplinas_id") REFERENCES "public"."disciplinas"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_periodos_fk" FOREIGN KEY ("periodos_id") REFERENCES "public"."periodos"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "obras_autor_cat_idx" ON "obras" USING btree ("autor_cat_id");
  CREATE INDEX "obras_periodo_cat_idx" ON "obras" USING btree ("periodo_cat_id");
  CREATE INDEX "obras_tecnica_cat_idx" ON "obras" USING btree ("tecnica_cat_id");
  CREATE INDEX "obras_disciplina_cat_idx" ON "obras" USING btree ("disciplina_cat_id");
  CREATE INDEX "_obras_v_version_version_autor_cat_idx" ON "_obras_v" USING btree ("version_autor_cat_id");
  CREATE INDEX "_obras_v_version_version_periodo_cat_idx" ON "_obras_v" USING btree ("version_periodo_cat_id");
  CREATE INDEX "_obras_v_version_version_tecnica_cat_idx" ON "_obras_v" USING btree ("version_tecnica_cat_id");
  CREATE INDEX "_obras_v_version_version_disciplina_cat_idx" ON "_obras_v" USING btree ("version_disciplina_cat_id");
  CREATE INDEX "payload_locked_documents_rels_autores_id_idx" ON "payload_locked_documents_rels" USING btree ("autores_id");
  CREATE INDEX "payload_locked_documents_rels_tecnicas_id_idx" ON "payload_locked_documents_rels" USING btree ("tecnicas_id");
  CREATE INDEX "payload_locked_documents_rels_disciplinas_id_idx" ON "payload_locked_documents_rels" USING btree ("disciplinas_id");
  CREATE INDEX "payload_locked_documents_rels_periodos_id_idx" ON "payload_locked_documents_rels" USING btree ("periodos_id");
  DROP TYPE "public"."enum_obras_periodo";
  DROP TYPE "public"."enum__obras_v_version_periodo";
  -- Tipo de obra pasa a ser Disciplina (INBAL-293): las obras sin disciplina toman su tipo,
  -- que también es un término del catálogo de disciplinas. El tipo se conserva.
  UPDATE "obras" SET "disciplina" = "tipo"::text WHERE coalesce("disciplina", '') = '' AND "tipo" IS NOT NULL;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_obras_periodo" AS ENUM('Arte Colonial', 'Siglo XIX', 'Arte Moderno', 'Arte Contemporáneo', 'Sin fecha');
  CREATE TYPE "public"."enum__obras_v_version_periodo" AS ENUM('Arte Colonial', 'Siglo XIX', 'Arte Moderno', 'Arte Contemporáneo', 'Sin fecha');
  ALTER TABLE "autores_variantes" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "autores" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "tecnicas_variantes" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "tecnicas" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "disciplinas_variantes" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "disciplinas" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "periodos_variantes" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "periodos" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "autores_variantes" CASCADE;
  DROP TABLE "autores" CASCADE;
  DROP TABLE "tecnicas_variantes" CASCADE;
  DROP TABLE "tecnicas" CASCADE;
  DROP TABLE "disciplinas_variantes" CASCADE;
  DROP TABLE "disciplinas" CASCADE;
  DROP TABLE "periodos_variantes" CASCADE;
  DROP TABLE "periodos" CASCADE;
  ALTER TABLE "obras" DROP CONSTRAINT "obras_autor_cat_id_autores_id_fk";
  
  ALTER TABLE "obras" DROP CONSTRAINT "obras_periodo_cat_id_periodos_id_fk";
  
  ALTER TABLE "obras" DROP CONSTRAINT "obras_tecnica_cat_id_tecnicas_id_fk";
  
  ALTER TABLE "obras" DROP CONSTRAINT "obras_disciplina_cat_id_disciplinas_id_fk";
  
  ALTER TABLE "_obras_v" DROP CONSTRAINT "_obras_v_version_autor_cat_id_autores_id_fk";
  
  ALTER TABLE "_obras_v" DROP CONSTRAINT "_obras_v_version_periodo_cat_id_periodos_id_fk";
  
  ALTER TABLE "_obras_v" DROP CONSTRAINT "_obras_v_version_tecnica_cat_id_tecnicas_id_fk";
  
  ALTER TABLE "_obras_v" DROP CONSTRAINT "_obras_v_version_disciplina_cat_id_disciplinas_id_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_autores_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_tecnicas_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_disciplinas_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_periodos_fk";
  
  DROP INDEX "obras_autor_cat_idx";
  DROP INDEX "obras_periodo_cat_idx";
  DROP INDEX "obras_tecnica_cat_idx";
  DROP INDEX "obras_disciplina_cat_idx";
  DROP INDEX "_obras_v_version_version_autor_cat_idx";
  DROP INDEX "_obras_v_version_version_periodo_cat_idx";
  DROP INDEX "_obras_v_version_version_tecnica_cat_idx";
  DROP INDEX "_obras_v_version_version_disciplina_cat_idx";
  DROP INDEX "payload_locked_documents_rels_autores_id_idx";
  DROP INDEX "payload_locked_documents_rels_tecnicas_id_idx";
  DROP INDEX "payload_locked_documents_rels_disciplinas_id_idx";
  DROP INDEX "payload_locked_documents_rels_periodos_id_idx";
  ALTER TABLE "obras" ALTER COLUMN "autor" SET NOT NULL;
  ALTER TABLE "obras" ALTER COLUMN "periodo" SET DATA TYPE "public"."enum_obras_periodo" USING "periodo"::"public"."enum_obras_periodo";
  ALTER TABLE "_obras_v" ALTER COLUMN "version_autor" SET NOT NULL;
  ALTER TABLE "_obras_v" ALTER COLUMN "version_periodo" SET DATA TYPE "public"."enum__obras_v_version_periodo" USING "version_periodo"::"public"."enum__obras_v_version_periodo";
  ALTER TABLE "obras" DROP COLUMN "autor_cat_id";
  ALTER TABLE "obras" DROP COLUMN "periodo_cat_id";
  ALTER TABLE "obras" DROP COLUMN "tecnica_cat_id";
  ALTER TABLE "obras" DROP COLUMN "disciplina_cat_id";
  ALTER TABLE "_obras_v" DROP COLUMN "version_autor_cat_id";
  ALTER TABLE "_obras_v" DROP COLUMN "version_periodo_cat_id";
  ALTER TABLE "_obras_v" DROP COLUMN "version_tecnica_cat_id";
  ALTER TABLE "_obras_v" DROP COLUMN "version_disciplina_cat_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "autores_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "tecnicas_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "disciplinas_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "periodos_id";`)
}
