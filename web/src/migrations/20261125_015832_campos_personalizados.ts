import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "obras_campos_personalizados" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"nombre" varchar NOT NULL,
  	"contenido" varchar NOT NULL
  );
  
  CREATE TABLE "_obras_v_version_campos_personalizados" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"nombre" varchar NOT NULL,
  	"contenido" varchar NOT NULL,
  	"_uuid" varchar
  );
  
  ALTER TABLE "obras_campos_personalizados" ADD CONSTRAINT "obras_campos_personalizados_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."obras"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_obras_v_version_campos_personalizados" ADD CONSTRAINT "_obras_v_version_campos_personalizados_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_obras_v"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "obras_campos_personalizados_order_idx" ON "obras_campos_personalizados" USING btree ("_order");
  CREATE INDEX "obras_campos_personalizados_parent_id_idx" ON "obras_campos_personalizados" USING btree ("_parent_id");
  CREATE INDEX "_obras_v_version_campos_personalizados_order_idx" ON "_obras_v_version_campos_personalizados" USING btree ("_order");
  CREATE INDEX "_obras_v_version_campos_personalizados_parent_id_idx" ON "_obras_v_version_campos_personalizados" USING btree ("_parent_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "obras_campos_personalizados" CASCADE;
  DROP TABLE "_obras_v_version_campos_personalizados" CASCADE;`)
}
