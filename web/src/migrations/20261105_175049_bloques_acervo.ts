import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "acervos" ADD COLUMN "curaduria_visible" boolean DEFAULT true;
  ALTER TABLE "acervos" ADD COLUMN "curaduria_recorrido_id" integer;
  ALTER TABLE "acervos" ADD COLUMN "obra_mes_visible" boolean DEFAULT true;
  ALTER TABLE "acervos" ADD COLUMN "obra_mes_titulo" varchar DEFAULT 'Obra comentada del mes';
  ALTER TABLE "acervos" ADD COLUMN "obra_mes_obra_id" integer;
  ALTER TABLE "acervos" ADD COLUMN "obra_mes_comentario" varchar;
  ALTER TABLE "acervos" ADD COLUMN "obra_mes_imagen_id" integer;
  ALTER TABLE "acervos" ADD COLUMN "fundacional_visible" boolean DEFAULT true;
  ALTER TABLE "acervos" ADD COLUMN "fundacional_titulo" varchar DEFAULT 'Colección fundacional';
  ALTER TABLE "acervos" ADD COLUMN "fundacional_intro" varchar;
  ALTER TABLE "acervos" ADD COLUMN "fundacional_imagen_id" integer;
  ALTER TABLE "acervos_rels" ADD COLUMN "obras_id" integer;
  ALTER TABLE "acervos" ADD CONSTRAINT "acervos_curaduria_recorrido_id_curadurias_id_fk" FOREIGN KEY ("curaduria_recorrido_id") REFERENCES "public"."curadurias"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "acervos" ADD CONSTRAINT "acervos_obra_mes_obra_id_obras_id_fk" FOREIGN KEY ("obra_mes_obra_id") REFERENCES "public"."obras"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "acervos" ADD CONSTRAINT "acervos_obra_mes_imagen_id_media_id_fk" FOREIGN KEY ("obra_mes_imagen_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "acervos" ADD CONSTRAINT "acervos_fundacional_imagen_id_media_id_fk" FOREIGN KEY ("fundacional_imagen_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "acervos_rels" ADD CONSTRAINT "acervos_rels_obras_fk" FOREIGN KEY ("obras_id") REFERENCES "public"."obras"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "acervos_curaduria_curaduria_recorrido_idx" ON "acervos" USING btree ("curaduria_recorrido_id");
  CREATE INDEX "acervos_obra_mes_obra_mes_obra_idx" ON "acervos" USING btree ("obra_mes_obra_id");
  CREATE INDEX "acervos_obra_mes_obra_mes_imagen_idx" ON "acervos" USING btree ("obra_mes_imagen_id");
  CREATE INDEX "acervos_fundacional_fundacional_imagen_idx" ON "acervos" USING btree ("fundacional_imagen_id");
  CREATE INDEX "acervos_rels_obras_id_idx" ON "acervos_rels" USING btree ("obras_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "acervos" DROP CONSTRAINT "acervos_curaduria_recorrido_id_curadurias_id_fk";
  
  ALTER TABLE "acervos" DROP CONSTRAINT "acervos_obra_mes_obra_id_obras_id_fk";
  
  ALTER TABLE "acervos" DROP CONSTRAINT "acervos_obra_mes_imagen_id_media_id_fk";
  
  ALTER TABLE "acervos" DROP CONSTRAINT "acervos_fundacional_imagen_id_media_id_fk";
  
  ALTER TABLE "acervos_rels" DROP CONSTRAINT "acervos_rels_obras_fk";
  
  DROP INDEX "acervos_curaduria_curaduria_recorrido_idx";
  DROP INDEX "acervos_obra_mes_obra_mes_obra_idx";
  DROP INDEX "acervos_obra_mes_obra_mes_imagen_idx";
  DROP INDEX "acervos_fundacional_fundacional_imagen_idx";
  DROP INDEX "acervos_rels_obras_id_idx";
  ALTER TABLE "acervos" DROP COLUMN "curaduria_visible";
  ALTER TABLE "acervos" DROP COLUMN "curaduria_recorrido_id";
  ALTER TABLE "acervos" DROP COLUMN "obra_mes_visible";
  ALTER TABLE "acervos" DROP COLUMN "obra_mes_titulo";
  ALTER TABLE "acervos" DROP COLUMN "obra_mes_obra_id";
  ALTER TABLE "acervos" DROP COLUMN "obra_mes_comentario";
  ALTER TABLE "acervos" DROP COLUMN "obra_mes_imagen_id";
  ALTER TABLE "acervos" DROP COLUMN "fundacional_visible";
  ALTER TABLE "acervos" DROP COLUMN "fundacional_titulo";
  ALTER TABLE "acervos" DROP COLUMN "fundacional_intro";
  ALTER TABLE "acervos" DROP COLUMN "fundacional_imagen_id";
  ALTER TABLE "acervos_rels" DROP COLUMN "obras_id";`)
}
