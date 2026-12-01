import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE IF NOT EXISTS "obras_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"media_id" integer
  );
  
  CREATE TABLE IF NOT EXISTS "_obras_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"media_id" integer
  );
  
  DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'obras_rels_parent_fk') THEN
      ALTER TABLE "obras_rels" ADD CONSTRAINT "obras_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."obras"("id") ON DELETE cascade ON UPDATE no action;
    END IF;
  END $$;
  DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'obras_rels_media_fk') THEN
      ALTER TABLE "obras_rels" ADD CONSTRAINT "obras_rels_media_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;
    END IF;
  END $$;
  DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = '_obras_v_rels_parent_fk') THEN
      ALTER TABLE "_obras_v_rels" ADD CONSTRAINT "_obras_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_obras_v"("id") ON DELETE cascade ON UPDATE no action;
    END IF;
  END $$;
  DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = '_obras_v_rels_media_fk') THEN
      ALTER TABLE "_obras_v_rels" ADD CONSTRAINT "_obras_v_rels_media_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;
    END IF;
  END $$;
  CREATE INDEX IF NOT EXISTS "obras_rels_order_idx" ON "obras_rels" USING btree ("order");
  CREATE INDEX IF NOT EXISTS "obras_rels_parent_idx" ON "obras_rels" USING btree ("parent_id");
  CREATE INDEX IF NOT EXISTS "obras_rels_path_idx" ON "obras_rels" USING btree ("path");
  CREATE INDEX IF NOT EXISTS "obras_rels_media_id_idx" ON "obras_rels" USING btree ("media_id");
  CREATE INDEX IF NOT EXISTS "_obras_v_rels_order_idx" ON "_obras_v_rels" USING btree ("order");
  CREATE INDEX IF NOT EXISTS "_obras_v_rels_parent_idx" ON "_obras_v_rels" USING btree ("parent_id");
  CREATE INDEX IF NOT EXISTS "_obras_v_rels_path_idx" ON "_obras_v_rels" USING btree ("path");
  CREATE INDEX IF NOT EXISTS "_obras_v_rels_media_id_idx" ON "_obras_v_rels" USING btree ("media_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE IF EXISTS "obras_rels" CASCADE;
  DROP TABLE IF EXISTS "_obras_v_rels" CASCADE;`)
}
