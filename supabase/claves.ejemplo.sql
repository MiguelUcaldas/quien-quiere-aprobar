-- Copia este archivo como supabase/claves.sql (ese archivo NO se sube al repositorio),
-- cambia cada CLAVE_... por la clave real y ejecútalo en el editor SQL de Supabase.
-- Las claves no distinguen mayúsculas de minúsculas: por eso se guardan con lower(trim(...)).

update equipos set clave_hash = crypt(lower(trim('CLAVE_EQUIPO_1')), gen_salt('bf')) where id = 1;
update equipos set clave_hash = crypt(lower(trim('CLAVE_EQUIPO_2')), gen_salt('bf')) where id = 2;
update equipos set clave_hash = crypt(lower(trim('CLAVE_EQUIPO_3')), gen_salt('bf')) where id = 3;
update equipos set clave_hash = crypt(lower(trim('CLAVE_EQUIPO_4')), gen_salt('bf')) where id = 4;
update equipos set clave_hash = crypt(lower(trim('CLAVE_EQUIPO_5')), gen_salt('bf')) where id = 5;
update equipos set clave_hash = crypt(lower(trim('CLAVE_EQUIPO_6')), gen_salt('bf')) where id = 6;
update equipos set clave_hash = crypt(lower(trim('CLAVE_EQUIPO_7')), gen_salt('bf')) where id = 7;
update equipos set clave_hash = crypt(lower(trim('CLAVE_EQUIPO_8')), gen_salt('bf')) where id = 8;
update equipos set clave_hash = crypt(lower(trim('CLAVE_EQUIPO_9')), gen_salt('bf')) where id = 9;
update administrador set clave_hash = crypt(lower(trim('CLAVE_ADMIN')), gen_salt('bf')) where id = 1;

-- Si cambias de clave a mitad de camino, libera la sesión del equipo desde el panel.
