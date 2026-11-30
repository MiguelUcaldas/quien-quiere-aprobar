-- =====================================================================
-- ¿Quién quiere aprobar? — MODO MESA (juego individual desde el celular)
-- Se aplica DESPUÉS de esquema.sql. No modifica nada del modo duelos:
-- solo agrega tablas y funciones nuevas y reutiliza la tabla preguntas.
-- Se puede ejecutar de una sola vez en el editor SQL de Supabase.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------

-- Configuración del modo mesa (una sola fila). Los segundos se pueden bajar
-- para las pruebas; en la clase son 60.
create table mesa_configuracion (
  id                   int primary key check (id = 1),
  segundos_pregunta    int not null default 60 check (segundos_pregunta between 1 and 600)
);

insert into mesa_configuracion (id) values (1);

create table partidas_mesa (
  id                     uuid primary key default gen_random_uuid(),
  nombre                 text not null,
  nombre_normalizado     text not null,
  equipo                 int not null check (equipo between 1 and 10),
  vidas                  int not null default 3,
  nota                   numeric(2,1) not null default 2.0,
  aciertos               int not null default 0,
  preguntas_respondidas  int not null default 0,
  usado_5050             bool not null default false,
  usado_cambio           bool not null default false,
  preguntas_usadas       text[] not null default '{}',
  pregunta_actual        text,
  inicio_pregunta        timestamptz,
  segundos_pregunta      int not null default 60,
  opciones_quitadas      text[] not null default '{}',
  -- Resultado de la última respuesta mientras se muestra la explicación.
  -- Es null cuando hay una pregunta en juego.
  ultima_respuesta       jsonb,
  estado                 text not null default 'jugando' check (estado in ('jugando', 'terminada')),
  creada                 timestamptz not null default now(),
  terminada              timestamptz
);

create index partidas_mesa_persona on partidas_mesa (nombre_normalizado, equipo);
create index partidas_mesa_creada on partidas_mesa (creada desc);

-- Permisos: nadie lee estas tablas directamente; todo pasa por las funciones.
alter table mesa_configuracion enable row level security;
alter table partidas_mesa enable row level security;
revoke all on mesa_configuracion from anon, authenticated;
revoke all on partidas_mesa from anon, authenticated;

-- ---------------------------------------------------------------------
-- Funciones internas (no se pueden llamar desde el navegador)
-- ---------------------------------------------------------------------

-- Minúsculas, sin tildes y sin espacios dobles. "  María  JOSÉ " -> "maria jose"
create function mesa_normalizar(p_texto text) returns text
language sql immutable set search_path = public, extensions as $$
  select regexp_replace(
           translate(lower(trim(coalesce(p_texto, ''))),
                     'áàäâãéèëêíìïîóòöôõúùüûñç', 'aaaaaeeeeiiiiooooouuuunc'),
           '\s+', ' ', 'g');
$$;

-- Nivel de cada una de las 6 preguntas: 5 de nivel 1 y la última de nivel 2.
create function mesa_nivel_de_posicion(p_posicion int) returns int
language sql immutable as $$
  select case when p_posicion >= 6 then 2 else 1 end;
$$;

-- Elige al azar una pregunta que no se haya usado en esta partida:
-- primero del nivel pedido y, si no quedan, del nivel más cercano.
create function mesa_elegir_pregunta(p_nivel int, p_usadas text[]) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_id text;
begin
  select id into v_id
    from preguntas
   where not (id = any (coalesce(p_usadas, '{}')))
   order by abs(nivel - p_nivel), random()
   limit 1;
  if v_id is null then
    raise exception 'No hay preguntas cargadas. Avisa al moderador.';
  end if;
  return v_id;
end $$;

-- Busca la partida y la bloquea para que dos toques seguidos no se mezclen.
create function mesa_bloquear(p_id uuid) returns partidas_mesa
language plpgsql security definer set search_path = public, extensions as $$
declare
  v partidas_mesa;
begin
  select * into v from partidas_mesa where id = p_id for update;
  if v.id is null then
    raise exception 'Partida no encontrada. Empieza una nueva.';
  end if;
  return v;
end $$;

-- Aplica una respuesta (o el tiempo agotado) a la pregunta en juego.
create function mesa_resolver(p_id uuid, p_opcion text, p_tiempo_agotado bool) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v partidas_mesa;
  q preguntas;
  v_acerto bool;
  v_aciertos int;
  v_vidas int;
  v_respondidas int;
  v_termina bool;
begin
  select * into v from partidas_mesa where id = p_id;
  select * into q from preguntas where id = v.pregunta_actual;
  v_acerto := not p_tiempo_agotado and q.correcta = p_opcion;
  v_aciertos := v.aciertos + case when v_acerto then 1 else 0 end;
  v_vidas := v.vidas - case when v_acerto then 0 else 1 end;
  v_respondidas := v.preguntas_respondidas + 1;
  v_termina := v_vidas <= 0 or v_respondidas >= 6;

  update partidas_mesa
     set aciertos = v_aciertos,
         vidas = greatest(0, v_vidas),
         nota = least(5.0, 2.0 + 0.5 * v_aciertos),
         preguntas_respondidas = v_respondidas,
         ultima_respuesta = jsonb_build_object(
           'acerto', v_acerto,
           'opcion', case when p_tiempo_agotado then null else p_opcion end,
           'tiempo_agotado', p_tiempo_agotado,
           'correcta', q.correcta,
           'explicacion', q.explicacion),
         estado = case when v_termina then 'terminada' else 'jugando' end,
         terminada = case when v_termina then now() else null end
   where id = p_id;
end $$;

-- Si la pregunta en juego ya venció (con 2 s de gracia por la red),
-- la cuenta como tiempo agotado. Así una recarga tarde no deja trampas.
create function mesa_vencer_si_toca(p_id uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v partidas_mesa;
begin
  select * into v from partidas_mesa where id = p_id;
  if v.estado = 'jugando' and v.ultima_respuesta is null and v.inicio_pregunta is not null
     and now() > v.inicio_pregunta + make_interval(secs => v.segundos_pregunta + 2) then
    perform mesa_resolver(p_id, null, true);
  end if;
end $$;

-- Lo que ve el jugador. La respuesta correcta solo aparece después de responder.
create function mesa_vista(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v partidas_mesa;
  q preguntas;
  v_fase text;
  v_pregunta jsonb := null;
begin
  select * into v from partidas_mesa where id = p_id;
  v_fase := case
              when v.ultima_respuesta is not null then 'resultado'
              when v.estado = 'terminada' then 'terminada'
              else 'pregunta' end;
  if v.pregunta_actual is not null and v_fase <> 'terminada' then
    select * into q from preguntas where id = v.pregunta_actual;
    v_pregunta := jsonb_build_object(
      'numero', least(6, v.preguntas_respondidas + case when v_fase = 'pregunta' then 1 else 0 end),
      'nivel', q.nivel,
      'area', q.area,
      'enunciado', q.enunciado,
      'opciones', q.opciones,
      'opciones_quitadas', to_jsonb(v.opciones_quitadas),
      'inicio', v.inicio_pregunta,
      'fin', v.inicio_pregunta + make_interval(secs => v.segundos_pregunta));
  end if;
  return jsonb_build_object(
    'id', v.id,
    'nombre', v.nombre,
    'equipo', v.equipo,
    'vidas', v.vidas,
    'nota', v.nota,
    'aciertos', v.aciertos,
    'preguntas_respondidas', v.preguntas_respondidas,
    'total_preguntas', 6,
    'usado_5050', v.usado_5050,
    'usado_cambio', v.usado_cambio,
    'estado', v.estado,
    'fase', v_fase,
    'pregunta', v_pregunta,
    'resultado', v.ultima_respuesta);
end $$;

revoke execute on function mesa_elegir_pregunta(int, text[]) from public, anon, authenticated;
revoke execute on function mesa_bloquear(uuid) from public, anon, authenticated;
revoke execute on function mesa_resolver(uuid, text, bool) from public, anon, authenticated;
revoke execute on function mesa_vencer_si_toca(uuid) from public, anon, authenticated;
revoke execute on function mesa_vista(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Funciones RPC públicas del jugador (sin clave: el id de la partida es
-- un uuid al azar que solo conoce el celular que la empezó)
-- ---------------------------------------------------------------------

create function mesa_iniciar(p_nombre text, p_equipo int) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_nombre text := regexp_replace(trim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
  v_pregunta text;
  v_id uuid;
begin
  if length(v_nombre) < 3 then
    raise exception 'Escribe tu nombre completo.';
  end if;
  if length(v_nombre) > 80 then
    raise exception 'El nombre es muy largo.';
  end if;
  if p_equipo is null or p_equipo not between 1 and 10 then
    raise exception 'Elige tu equipo de trabajo (1 a 10).';
  end if;
  v_pregunta := mesa_elegir_pregunta(mesa_nivel_de_posicion(1), '{}');
  insert into partidas_mesa (nombre, nombre_normalizado, equipo, preguntas_usadas, pregunta_actual,
                             inicio_pregunta, segundos_pregunta)
  values (v_nombre, mesa_normalizar(v_nombre), p_equipo, array[v_pregunta], v_pregunta,
          now(), (select segundos_pregunta from mesa_configuracion where id = 1))
  returning id into v_id;
  return mesa_vista(v_id);
end $$;

create function mesa_estado(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform mesa_bloquear(p_id);
  perform mesa_vencer_si_toca(p_id);
  return mesa_vista(p_id);
end $$;

-- p_opcion null = el tiempo se acabó en el celular. El servidor lo comprueba.
create function mesa_responder(p_id uuid, p_opcion text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v partidas_mesa := mesa_bloquear(p_id);
  v_opcion text := upper(trim(coalesce(p_opcion, '')));
  v_transcurrido numeric;
begin
  if v.estado <> 'jugando' or v.ultima_respuesta is not null then
    raise exception 'Esta pregunta ya fue respondida.';
  end if;
  v_transcurrido := extract(epoch from now() - v.inicio_pregunta);

  if v_opcion = '' then
    -- Tiempo agotado avisado por el celular (1 s de tolerancia por relojes)
    if v_transcurrido < v.segundos_pregunta - 1 then
      raise exception 'Todavía queda tiempo para responder.';
    end if;
    perform mesa_resolver(p_id, null, true);
  else
    if v_opcion not in ('A', 'B', 'C', 'D') then
      raise exception 'Opción no válida.';
    end if;
    if v_opcion = any (v.opciones_quitadas) then
      raise exception 'Esa opción fue eliminada por el 50:50.';
    end if;
    -- 2 s de gracia por la demora de la red; después cuenta como tiempo agotado
    perform mesa_resolver(p_id, v_opcion, v_transcurrido > v.segundos_pregunta + 2);
  end if;
  return mesa_vista(p_id);
end $$;

create function mesa_siguiente(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v partidas_mesa := mesa_bloquear(p_id);
  v_pregunta text;
begin
  if v.estado = 'terminada' then
    -- Ya no hay más preguntas: se limpia el resultado y queda la pantalla final
    update partidas_mesa set ultima_respuesta = null where id = p_id;
    return mesa_vista(p_id);
  end if;
  if v.ultima_respuesta is null then
    -- Ya hay una pregunta en juego (por ejemplo, doble toque en "Siguiente")
    return mesa_vista(p_id);
  end if;
  v_pregunta := mesa_elegir_pregunta(mesa_nivel_de_posicion(v.preguntas_respondidas + 1), v.preguntas_usadas);
  update partidas_mesa
     set pregunta_actual = v_pregunta,
         preguntas_usadas = preguntas_usadas || v_pregunta,
         inicio_pregunta = now(),
         opciones_quitadas = '{}',
         ultima_respuesta = null
   where id = p_id;
  return mesa_vista(p_id);
end $$;

create function mesa_usar_5050(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v partidas_mesa := mesa_bloquear(p_id);
  v_correcta text;
  v_quitadas text[];
begin
  perform mesa_vencer_si_toca(p_id);
  select * into v from partidas_mesa where id = p_id;
  if v.estado <> 'jugando' or v.ultima_respuesta is not null then
    raise exception 'No hay una pregunta en juego.';
  end if;
  if v.usado_5050 then
    raise exception 'Ya usaste el 50:50 en esta partida.';
  end if;
  select correcta into v_correcta from preguntas where id = v.pregunta_actual;
  select array_agg(letra order by letra) into v_quitadas
    from (select letra from unnest(array['A', 'B', 'C', 'D']) as letra
           where letra <> v_correcta order by random() limit 2) as t;
  update partidas_mesa set usado_5050 = true, opciones_quitadas = v_quitadas where id = p_id;
  return mesa_vista(p_id);
end $$;

-- Cambia la pregunta en juego por otra del mismo nivel. No quita vida
-- y el reloj vuelve a empezar.
create function mesa_cambiar_pregunta(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v partidas_mesa := mesa_bloquear(p_id);
  v_nivel int;
  v_pregunta text;
begin
  perform mesa_vencer_si_toca(p_id);
  select * into v from partidas_mesa where id = p_id;
  if v.estado <> 'jugando' or v.ultima_respuesta is not null then
    raise exception 'No hay una pregunta en juego.';
  end if;
  if v.usado_cambio then
    raise exception 'Ya cambiaste una pregunta en esta partida.';
  end if;
  select nivel into v_nivel from preguntas where id = v.pregunta_actual;
  v_pregunta := mesa_elegir_pregunta(coalesce(v_nivel, 1), v.preguntas_usadas);
  update partidas_mesa
     set usado_cambio = true,
         pregunta_actual = v_pregunta,
         preguntas_usadas = preguntas_usadas || v_pregunta,
         inicio_pregunta = now(),
         opciones_quitadas = '{}'
   where id = p_id;
  return mesa_vista(p_id);
end $$;

-- ---------------------------------------------------------------------
-- Funciones RPC del administrador (validan el token de sesión de admin)
-- ---------------------------------------------------------------------

create function admin_mesa_listar(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform sesion_admin(p_token);
  return jsonb_build_object(
    'partidas', (select coalesce(jsonb_agg(jsonb_build_object(
                   'id', m.id, 'nombre', m.nombre, 'equipo', m.equipo, 'nota', m.nota,
                   'aciertos', m.aciertos, 'vidas', m.vidas,
                   'preguntas_respondidas', m.preguntas_respondidas, 'estado', m.estado,
                   'creada', m.creada, 'terminada', m.terminada) order by m.creada desc), '[]'::jsonb)
                 from partidas_mesa m),
    'resumen', jsonb_build_object(
      'personas', (select count(distinct (nombre_normalizado, equipo)) from partidas_mesa),
      'partidas', (select count(*) from partidas_mesa),
      'terminadas', (select count(*) from partidas_mesa where estado = 'terminada'),
      'nota_promedio', (select round(avg(nota), 2) from partidas_mesa where estado = 'terminada')),
    'preguntas', jsonb_build_object(
      '1', (select count(*) from preguntas where nivel = 1),
      '2', (select count(*) from preguntas where nivel = 2),
      '3', (select count(*) from preguntas where nivel = 3)),
    'segundos_pregunta', (select segundos_pregunta from mesa_configuracion where id = 1));
end $$;

-- Notas para el profesor: una fila por persona (nombre normalizado + equipo)
-- con su mejor nota y cuántos intentos hizo. También todos los intentos.
create function admin_mesa_exportar(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform sesion_admin(p_token);
  return jsonb_build_object(
    'por_persona', (select coalesce(jsonb_agg(jsonb_build_object(
                      'equipo', g.equipo, 'nombre', g.nombre, 'mejor_nota', g.mejor_nota,
                      'intentos', g.intentos) order by g.equipo, g.nombre_normalizado), '[]'::jsonb)
                    from (select equipo, nombre_normalizado,
                                 -- Se muestra el nombre como lo escribió la última vez
                                 (array_agg(nombre order by creada desc))[1] as nombre,
                                 max(nota) as mejor_nota,
                                 count(*) as intentos
                            from partidas_mesa
                           group by equipo, nombre_normalizado) as g),
    'intentos', (select coalesce(jsonb_agg(jsonb_build_object(
                   'equipo', m.equipo, 'nombre', m.nombre, 'nota', m.nota, 'aciertos', m.aciertos,
                   'vidas', m.vidas, 'preguntas_respondidas', m.preguntas_respondidas,
                   'usado_5050', m.usado_5050, 'usado_cambio', m.usado_cambio,
                   'estado', m.estado, 'creada', m.creada, 'terminada', m.terminada)
                   order by m.creada), '[]'::jsonb)
                 from partidas_mesa m));
end $$;

-- Solo para pruebas: bajar los segundos por pregunta. En la clase: 60.
create function admin_mesa_configurar_tiempo(p_token uuid, p_segundos int) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform sesion_admin(p_token);
  if p_segundos is null or p_segundos not between 1 and 600 then
    raise exception 'Tiempo fuera de rango.';
  end if;
  update mesa_configuracion set segundos_pregunta = p_segundos where id = 1;
  return jsonb_build_object('ok', true, 'segundos_pregunta', p_segundos);
end $$;

-- Borra todas las partidas del modo mesa (para limpiar después de los ensayos).
create function admin_mesa_borrar_todo(p_token uuid, p_confirmacion text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_borradas int;
begin
  perform sesion_admin(p_token);
  if coalesce(p_confirmacion, '') <> 'BORRAR' then
    raise exception 'Para borrar escribe BORRAR.';
  end if;
  delete from partidas_mesa where true;
  get diagnostics v_borradas = row_count;
  return jsonb_build_object('ok', true, 'borradas', v_borradas);
end $$;

grant execute on function mesa_iniciar(text, int) to anon, authenticated;
grant execute on function mesa_estado(uuid) to anon, authenticated;
grant execute on function mesa_responder(uuid, text) to anon, authenticated;
grant execute on function mesa_siguiente(uuid) to anon, authenticated;
grant execute on function mesa_usar_5050(uuid) to anon, authenticated;
grant execute on function mesa_cambiar_pregunta(uuid) to anon, authenticated;
grant execute on function admin_mesa_listar(uuid) to anon, authenticated;
grant execute on function admin_mesa_exportar(uuid) to anon, authenticated;
grant execute on function admin_mesa_configurar_tiempo(uuid, int) to anon, authenticated;
grant execute on function admin_mesa_borrar_todo(uuid, text) to anon, authenticated;
