// Copia supabase/esquema.sql a la migración que usa `supabase db reset`.
// El archivo que se edita es siempre esquema.sql.
import { copyFileSync } from 'node:fs'

copyFileSync('supabase/esquema.sql', 'supabase/migrations/20261122000000_esquema.sql')
console.log('Migración actualizada desde supabase/esquema.sql')
