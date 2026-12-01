import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Supabase da permisos sobre public a sus roles de la API (anon y authenticated), y las tablas
// de Payload no usan RLS: si alguien enciende la Data API, cualquiera con la clave pública
// leería usuarios y bitácora. La app entra con su propio usuario y no los necesita. También
// cierra las tablas futuras. Sin esos roles (local y CI) no hace nada.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   DO $$
   DECLARE r text;
   BEGIN
     FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
       IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
         EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', r);
         EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', r);
         EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', r);
         EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', r);
       END IF;
     END LOOP;
   END $$;`)
}

// Sin regreso: devolver esos permisos reabriría el hueco.
export async function down(_args: MigrateDownArgs): Promise<void> {}
