import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE IF NOT EXISTS "sitio_menu" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"etiqueta" varchar NOT NULL,
  	"enlace" varchar NOT NULL
  );
  
  CREATE TABLE IF NOT EXISTS "sitio_pie_columnas_enlaces" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"etiqueta" varchar NOT NULL,
  	"enlace" varchar
  );
  
  CREATE TABLE IF NOT EXISTS "sitio_pie_columnas" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"titulo" varchar NOT NULL
  );
  
  CREATE TABLE IF NOT EXISTS "sitio" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"portada_ceja" varchar DEFAULT 'Instituto Nacional de Bellas Artes y Literatura',
  	"portada_linea1" varchar DEFAULT 'Patrimonio',
  	"portada_linea2" varchar DEFAULT 'artístico',
  	"portada_linea3" varchar DEFAULT 'de México',
  	"portada_frase_titulo" varchar DEFAULT 'Patrimonio en movimiento',
  	"portada_frase_texto" varchar DEFAULT 'Miles de obras de la red de museos del INBAL, catalogadas y abiertas al mundo entero.',
  	"accesos_ceja" varchar DEFAULT 'Explora el repositorio',
  	"accesos_titulo" varchar DEFAULT 'Recorre las obras',
  	"curaduria_ceja" varchar DEFAULT 'Curaduría inaugural',
  	"destacadas_ceja" varchar DEFAULT 'Selección curada',
  	"destacadas_titulo" varchar DEFAULT 'Obras destacadas',
  	"destacadas_enlace" varchar DEFAULT 'Ver galería completa',
  	"acervos_ceja" varchar DEFAULT 'Del espacio físico al acervo digital',
  	"acervos_titulo" varchar DEFAULT 'Explora por acervo',
  	"recursos_ceja" varchar DEFAULT 'Para investigadores y público',
  	"recursos_titulo" varchar DEFAULT 'Recursos para investigación',
  	"entrada_obras_titulo" varchar DEFAULT 'Obras',
  	"entrada_obras_texto" varchar DEFAULT 'Explora el patrimonio artístico nacional a través del acervo digitalizado de los museos del INBAL. Filtra por época, museo o técnica',
  	"entrada_acervos_titulo" varchar DEFAULT 'Acervos',
  	"entrada_acervos_texto" varchar DEFAULT 'Selecciona el acervo para conocer su información, explorar su colección digitalizada y recorrer sus curadurías. Del espacio físico al acervo digital.',
  	"entrada_curadurias_titulo" varchar DEFAULT 'Curadurías',
  	"entrada_curadurias_texto" varchar DEFAULT 'Recorridos temáticos comentados por el equipo curatorial del INBAL. Salas sin muros que cruzan épocas y acervos.',
  	"pie_frase" varchar DEFAULT 'Preservar, organizar y difundir el patrimonio artístico de México. Un proyecto de la Coordinación de Artes Visuales.',
  	"pie_legal" varchar DEFAULT 'Instituto Nacional de Bellas Artes y Literatura · Secretaría de Cultura · Gobierno de México',
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  DO $$ BEGIN ALTER TABLE "sitio_menu" ADD CONSTRAINT "sitio_menu_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."sitio"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  DO $$ BEGIN ALTER TABLE "sitio_pie_columnas_enlaces" ADD CONSTRAINT "sitio_pie_columnas_enlaces_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."sitio_pie_columnas"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  DO $$ BEGIN ALTER TABLE "sitio_pie_columnas" ADD CONSTRAINT "sitio_pie_columnas_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."sitio"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  CREATE INDEX IF NOT EXISTS "sitio_menu_order_idx" ON "sitio_menu" USING btree ("_order");
  CREATE INDEX IF NOT EXISTS "sitio_menu_parent_id_idx" ON "sitio_menu" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "sitio_pie_columnas_enlaces_order_idx" ON "sitio_pie_columnas_enlaces" USING btree ("_order");
  CREATE INDEX IF NOT EXISTS "sitio_pie_columnas_enlaces_parent_id_idx" ON "sitio_pie_columnas_enlaces" USING btree ("_parent_id");
  CREATE INDEX IF NOT EXISTS "sitio_pie_columnas_order_idx" ON "sitio_pie_columnas" USING btree ("_order");
  CREATE INDEX IF NOT EXISTS "sitio_pie_columnas_parent_id_idx" ON "sitio_pie_columnas" USING btree ("_parent_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE IF EXISTS "sitio_menu" CASCADE;
  DROP TABLE IF EXISTS "sitio_pie_columnas_enlaces" CASCADE;
  DROP TABLE IF EXISTS "sitio_pie_columnas" CASCADE;
  DROP TABLE IF EXISTS "sitio" CASCADE;`)
}
