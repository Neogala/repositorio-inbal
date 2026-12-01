import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "sitio_investigacion_enlaces" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"etiqueta" varchar NOT NULL,
  	"enlace" varchar NOT NULL,
  	"descripcion" varchar
  );
  
  ALTER TABLE "sitio" ADD COLUMN "investigacion_titulo" varchar DEFAULT 'Investigación';
  ALTER TABLE "sitio" ADD COLUMN "investigacion_texto" varchar DEFAULT 'Herramientas para investigadores, estudiantes y público especializado: busca con precisión en todo el acervo, cita obras correctamente y conoce cómo está catalogado y licenciado el repositorio.';
  ALTER TABLE "sitio" ADD COLUMN "investigacion_imagen_id" integer;
  ALTER TABLE "sitio" ADD COLUMN "investigacion_estado_titulo" varchar DEFAULT 'Estado del repositorio';
  ALTER TABLE "sitio" ADD COLUMN "investigacion_estado_texto" varchar DEFAULT 'Cifras del acervo digitalizado y su cobertura por museo.';
  ALTER TABLE "sitio" ADD COLUMN "investigacion_estado_nota" varchar DEFAULT 'Las cifras se calculan sobre las obras cargadas actualmente en la colección.';
  ALTER TABLE "sitio" ADD COLUMN "investigacion_licencias_titulo" varchar DEFAULT 'Licencias y reutilización';
  ALTER TABLE "sitio" ADD COLUMN "investigacion_licencias_texto" varchar DEFAULT 'Cómo puedes usar imágenes y metadatos, y cómo dar el crédito adecuado.';
  ALTER TABLE "sitio" ADD COLUMN "investigacion_libre_titulo" varchar DEFAULT 'Uso libre';
  ALTER TABLE "sitio" ADD COLUMN "investigacion_reservados_titulo" varchar DEFAULT 'Uso conforme a política';
  ALTER TABLE "sitio" ADD COLUMN "investigacion_libre_texto" varchar DEFAULT 'Obras cuyos derechos patrimoniales han expirado. Imágenes en alta resolución descargables y reutilizables, incluso con fines comerciales, citando la fuente.';
  ALTER TABLE "sitio" ADD COLUMN "investigacion_reservados_texto" varchar DEFAULT 'Obras aún protegidas (en México, vida del autor más 100 años). Consulta disponible en línea; la reutilización requiere autorización.';
  ALTER TABLE "sitio" ADD COLUMN "investigacion_licencias_nota" varchar DEFAULT 'Los metadatos del repositorio se publican bajo el estándar CENCROPAM para su reutilización académica. Da crédito con la cita generada en el módulo de Citación.';
  ALTER TABLE "sitio" ADD COLUMN "investigacion_recursos_titulo" varchar DEFAULT 'Documentos y enlaces';
  ALTER TABLE "sitio" ADD COLUMN "investigacion_recursos_texto" varchar DEFAULT 'Guías, normas y materiales de consulta del repositorio.';
  ALTER TABLE "sitio" ADD COLUMN "investigacion_contacto_titulo" varchar DEFAULT 'Contacto con curadurías';
  ALTER TABLE "sitio" ADD COLUMN "investigacion_contacto_texto" varchar DEFAULT 'Para consultas académicas, solicitudes de uso o para reportar datos y nuevos hallazgos sobre una obra.';
  ALTER TABLE "sitio_investigacion_enlaces" ADD CONSTRAINT "sitio_investigacion_enlaces_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."sitio"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "sitio_investigacion_enlaces_order_idx" ON "sitio_investigacion_enlaces" USING btree ("_order");
  CREATE INDEX "sitio_investigacion_enlaces_parent_id_idx" ON "sitio_investigacion_enlaces" USING btree ("_parent_id");
  ALTER TABLE "sitio" ADD CONSTRAINT "sitio_investigacion_imagen_id_media_id_fk" FOREIGN KEY ("investigacion_imagen_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "sitio_investigacion_imagen_idx" ON "sitio" USING btree ("investigacion_imagen_id");
  -- Supabase: la tabla nueva no se lee por su API pública (igual que cerrar_roles_publicos).
  REVOKE ALL ON TABLE "sitio_investigacion_enlaces" FROM PUBLIC;
  DO $$ BEGIN
    IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON TABLE "sitio_investigacion_enlaces" FROM anon; END IF;
    IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON TABLE "sitio_investigacion_enlaces" FROM authenticated; END IF;
  END $$;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "sitio_investigacion_enlaces" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "sitio_investigacion_enlaces" CASCADE;
  ALTER TABLE "sitio" DROP CONSTRAINT "sitio_investigacion_imagen_id_media_id_fk";
  
  DROP INDEX "sitio_investigacion_imagen_idx";
  ALTER TABLE "sitio" DROP COLUMN "investigacion_titulo";
  ALTER TABLE "sitio" DROP COLUMN "investigacion_texto";
  ALTER TABLE "sitio" DROP COLUMN "investigacion_imagen_id";
  ALTER TABLE "sitio" DROP COLUMN "investigacion_estado_titulo";
  ALTER TABLE "sitio" DROP COLUMN "investigacion_estado_texto";
  ALTER TABLE "sitio" DROP COLUMN "investigacion_estado_nota";
  ALTER TABLE "sitio" DROP COLUMN "investigacion_licencias_titulo";
  ALTER TABLE "sitio" DROP COLUMN "investigacion_licencias_texto";
  ALTER TABLE "sitio" DROP COLUMN "investigacion_libre_titulo";
  ALTER TABLE "sitio" DROP COLUMN "investigacion_reservados_titulo";
  ALTER TABLE "sitio" DROP COLUMN "investigacion_libre_texto";
  ALTER TABLE "sitio" DROP COLUMN "investigacion_reservados_texto";
  ALTER TABLE "sitio" DROP COLUMN "investigacion_licencias_nota";
  ALTER TABLE "sitio" DROP COLUMN "investigacion_recursos_titulo";
  ALTER TABLE "sitio" DROP COLUMN "investigacion_recursos_texto";
  ALTER TABLE "sitio" DROP COLUMN "investigacion_contacto_titulo";
  ALTER TABLE "sitio" DROP COLUMN "investigacion_contacto_texto";`)
}
