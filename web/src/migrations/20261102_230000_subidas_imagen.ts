import { sql, type MigrateUpArgs, type MigrateDownArgs } from '@payloadcms/db-postgres'

// Registro operativo, sin API de colección: solo lo usan los endpoints autenticados.
export async function up({ db }: MigrateUpArgs) {
  await db.execute(sql`
    CREATE TABLE subidas_imagen (
      id uuid PRIMARY KEY,
      usuario integer NOT NULL,
      nombre text NOT NULL,
      tipo text NOT NULL,
      tamano integer NOT NULL,
      estado text NOT NULL DEFAULT 'pendiente',
      manifiesto jsonb,
      media_id integer,
      creado timestamptz NOT NULL DEFAULT now(),
      actualizado timestamptz NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX subidas_imagen_un_proceso ON subidas_imagen ((true)) WHERE estado = 'procesando';
    CREATE INDEX subidas_imagen_limpieza ON subidas_imagen (actualizado);
    REVOKE ALL ON TABLE subidas_imagen FROM PUBLIC;
    DO $$ BEGIN
      IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON TABLE subidas_imagen FROM anon; END IF;
      IF EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON TABLE subidas_imagen FROM authenticated; END IF;
    END $$;
  `)
}

export async function down({ db }: MigrateDownArgs) {
  await db.execute(sql`DROP TABLE subidas_imagen`)
}
