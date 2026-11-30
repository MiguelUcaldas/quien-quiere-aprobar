-- =====================================================================
-- Desafío PMBOK — MODO MESA: borrar una partida individual desde el panel.
-- Se aplica DESPUÉS de 20261130000000_modo_mesa.sql. Solo agrega una función.
-- Se puede ejecutar de una sola vez en el editor SQL de Supabase.
-- =====================================================================

create or replace function mesa_borrar_partida(p_token uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_nombre text;
begin
  perform sesion_admin(p_token);
  delete from partidas_mesa where id = p_id returning nombre into v_nombre;
  if v_nombre is null then
    raise exception 'Esa partida ya no existe.';
  end if;
  return jsonb_build_object('ok', true, 'id', p_id, 'nombre', v_nombre);
end $$;

revoke execute on function mesa_borrar_partida(uuid, uuid) from public;
grant execute on function mesa_borrar_partida(uuid, uuid) to anon, authenticated;
