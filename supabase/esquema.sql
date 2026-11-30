-- =====================================================================
-- Desafío PMBOK — Gestión de Proyectos según PMBOK® 6ª edición
-- Esquema completo: tablas, permisos (RLS) y funciones RPC.
-- Se puede ejecutar de una sola vez en el editor SQL de Supabase.
-- Toda la lógica del juego vive aquí. El navegador solo muestra el estado.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------

create table equipos (
  id             int primary key check (id between 1 and 9),
  nombre         text not null,
  clave_hash     text,
  vidas          int not null default 3,
  nota           numeric(2,1) not null default 1.0,
  aciertos       int not null default 0,
  usado_5050     bool not null default false,
  usado_publico  bool not null default false,
  usado_llamada  bool not null default false,
  ultimo_latido  timestamptz
);

insert into equipos (id, nombre)
select i, 'Equipo ' || i from generate_series(1, 9) as i;

create table administrador (
  id          int primary key check (id = 1),
  clave_hash  text
);

insert into administrador (id) values (1);

create table sesiones (
  token      uuid primary key default gen_random_uuid(),
  rol        text not null check (rol in ('equipo', 'admin')),
  equipo_id  int references equipos(id),
  creada     timestamptz not null default now()
);

create table preguntas (
  id           text primary key,
  nivel        int not null check (nivel between 1 and 3),
  area         text not null,
  enunciado    text not null,
  opciones     jsonb not null,
  correcta     char(1) not null check (correcta in ('A', 'B', 'C', 'D')),
  explicacion  text not null,
  usada_en     timestamptz
);

create table duelos (
  id                 serial primary key,
  numero             int not null,
  equipo_a           int not null references equipos(id),
  equipo_b           int not null references equipos(id),
  pregunta_id        text not null references preguntas(id),
  fin_respuesta      timestamptz,
  segundos_en_pausa  numeric(7,3),
  equipo_que_fallo   int,
  equipo_que_acerto  int,
  resuelto           bool not null default false,
  desenlace          text
);

-- Una sola fila. Es la ÚNICA tabla que se publica por Realtime y no tiene secretos.
create table partida (
  id                  int primary key check (id = 1),
  estado              text not null default 'sin_iniciar'
                      check (estado in ('sin_iniciar', 'presentando_duelo', 'respondiendo',
                                        'votacion_publico', 'mostrando_resultado', 'finalizada')),
  nivel_actual        int not null default 1,
  duelo_actual        int references duelos(id) on delete set null,
  version             bigint not null default 0,
  ganador             int,
  empate_entre        int[],
  segundos_respuesta  int not null default 60,
  segundos_votacion   int not null default 60,
  segundos_llamada    int not null default 20
);

insert into partida (id) values (1);

create table respuestas (
  id              serial primary key,
  duelo_id        int not null references duelos(id) on delete cascade,
  equipo_id       int not null references equipos(id),
  opcion          char(1) not null,
  es_correcta     bool not null,
  momento         timestamptz not null default now(),
  respondida_por  int references equipos(id),
  unique (duelo_id, equipo_id)
);

create table usos_comodin (
  id                 serial primary key,
  duelo_id           int not null references duelos(id) on delete cascade,
  equipo_id          int not null references equipos(id),
  tipo               text not null check (tipo in ('5050', 'publico', 'llamada')),
  opciones_quitadas  text[],
  equipo_amigo       int references equipos(id),
  fin_votacion       timestamptz,
  estado             text not null default 'activo' check (estado in ('activo', 'cerrado')),
  momento            timestamptz not null default now()
);

create table votos_publico (
  id              serial primary key,
  duelo_id        int not null references duelos(id) on delete cascade,
  uso_comodin_id  int not null references usos_comodin(id) on delete cascade,
  equipo_votante  int not null references equipos(id),
  opcion          char(1) not null,
  momento         timestamptz not null default now(),
  unique (uso_comodin_id, equipo_votante)
);

create table historial (
  id       bigserial primary key,
  momento  timestamptz not null default clock_timestamp(),
  tipo     text not null,
  detalle  jsonb not null default '{}'::jsonb
);

create table resultados_guardados (
  id           serial primary key,
  guardado_en  timestamptz not null default now(),
  motivo       text not null check (motivo in ('finalizada', 'antes_de_reiniciar', 'manual')),
  datos        jsonb not null
);

-- ---------------------------------------------------------------------
-- Permisos: RLS en todo. anon solo puede leer la fila de partida.
-- ---------------------------------------------------------------------

alter table equipos enable row level security;
alter table administrador enable row level security;
alter table sesiones enable row level security;
alter table preguntas enable row level security;
alter table partida enable row level security;
alter table duelos enable row level security;
alter table respuestas enable row level security;
alter table usos_comodin enable row level security;
alter table votos_publico enable row level security;
alter table historial enable row level security;
alter table resultados_guardados enable row level security;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant select on partida to anon, authenticated;

create policy partida_lectura_publica on partida for select to anon, authenticated using (true);

-- Realtime solo para la tabla partida
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table partida;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Funciones internas (no se pueden llamar desde el navegador)
-- ---------------------------------------------------------------------

create function sesion_equipo(p_token uuid) returns int
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_equipo int;
begin
  select equipo_id into v_equipo from sesiones where token = p_token and rol = 'equipo';
  if v_equipo is null then
    raise exception 'Sesión no válida. Vuelve a ingresar con tu clave.';
  end if;
  return v_equipo;
end $$;

create function sesion_admin(p_token uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not exists (select 1 from sesiones where token = p_token and rol = 'admin') then
    raise exception 'Sesión no válida. Vuelve a ingresar con tu clave.';
  end if;
end $$;

create function registrar(p_tipo text, p_detalle jsonb) returns void
language sql security definer set search_path = public, extensions as $$
  insert into historial (tipo, detalle) values (p_tipo, p_detalle);
$$;

create function subir_version() returns void
language sql security definer set search_path = public, extensions as $$
  update partida set version = version + 1 where id = 1;
$$;

-- Aplica un cambio a un equipo respetando los topes (nota 0..5, vidas >= 0)
-- y devuelve el antes y el después para dejarlo en el historial.
create function aplicar_cambio(p_equipo int, p_nota numeric, p_vidas int, p_aciertos int, p_motivo text)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  antes equipos;
  despues equipos;
begin
  select * into antes from equipos where id = p_equipo for update;
  update equipos
     set nota = least(5.0, greatest(0.0, nota + p_nota)),
         vidas = greatest(0, vidas + p_vidas),
         aciertos = aciertos + p_aciertos
   where id = p_equipo
   returning * into despues;
  return jsonb_build_object(
    'equipo', p_equipo, 'motivo', p_motivo,
    'nota_antes', antes.nota, 'nota_despues', despues.nota,
    'vidas_antes', antes.vidas, 'vidas_despues', despues.vidas,
    'aciertos_antes', antes.aciertos, 'aciertos_despues', despues.aciertos);
end $$;

create function guardar_resultados(p_motivo text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  insert into resultados_guardados (motivo, datos)
  select p_motivo, jsonb_build_object(
    'partida', (select to_jsonb(p) - 'version' from partida p where id = 1),
    'equipos', (select jsonb_agg(jsonb_build_object(
                  'equipo', e.id, 'nombre', e.nombre, 'nota', e.nota,
                  'vidas', e.vidas, 'aciertos', e.aciertos) order by e.id)
                from equipos e),
    'historial', (select coalesce(jsonb_agg(jsonb_build_object(
                    'momento', h.momento, 'tipo', h.tipo, 'detalle', h.detalle) order by h.id), '[]'::jsonb)
                  from historial h));
end $$;

-- Elige una pregunta: primero no usadas del nivel pedido, luego del nivel más
-- cercano y, si ya se usaron todas, la que se usó hace más tiempo.
create function elegir_pregunta(p_nivel int) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_id text;
begin
  select id into v_id from preguntas
   where usada_en is null
   order by abs(nivel - p_nivel), nivel, random()
   limit 1;
  if v_id is null then
    select id into v_id from preguntas
     order by abs(nivel - p_nivel), nivel, usada_en asc nulls first, random()
     limit 1;
  end if;
  if v_id is null then
    raise exception 'No hay preguntas cargadas. Cárgalas desde el panel de administración.';
  end if;
  return v_id;
end $$;

create function cerrar_votacion(p_uso int) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uso usos_comodin;
  v_votos int;
begin
  select * into v_uso from usos_comodin where id = p_uso for update;
  if v_uso.estado <> 'activo' then
    return;
  end if;
  update usos_comodin set estado = 'cerrado' where id = p_uso;
  -- El cronómetro del duelo se reanuda con los segundos que le quedaban
  update duelos
     set fin_respuesta = now() + make_interval(secs => coalesce(segundos_en_pausa, 0)),
         segundos_en_pausa = null
   where id = v_uso.duelo_id;
  update partida set estado = 'respondiendo' where id = 1 and estado = 'votacion_publico';
  select count(*) into v_votos from votos_publico where uso_comodin_id = p_uso;
  perform registrar('votacion_cerrada', jsonb_build_object(
    'duelo', v_uso.duelo_id, 'equipo', v_uso.equipo_id, 'votos', v_votos));
  perform subir_version();
end $$;

-- Aplica la tabla de resultados (3.4), las décimas de llamada y público,
-- recalcula el nivel, revisa el fin de partida y cambia el estado.
create function resolver_duelo(p_duelo int) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  d duelos;
  v_correcta char(1);
  v_perdedor int;
  v_amigo int;
  v_cambios jsonb := '[]'::jsonb;
  v_desenlace text;
  v_resp_a respuestas;
  v_resp_b respuestas;
  v_voto record;
  v_min numeric;
  v_nivel_objetivo int;
  v_vivos int;
  v_ultimo int;
  v_eliminados text := '';
begin
  select * into d from duelos where id = p_duelo for update;
  if d.resuelto then
    return;
  end if;

  select correcta into v_correcta from preguntas where id = d.pregunta_id;
  select * into v_resp_a from respuestas where duelo_id = d.id and equipo_id = d.equipo_a;
  select * into v_resp_b from respuestas where duelo_id = d.id and equipo_id = d.equipo_b;

  if d.equipo_que_acerto is not null then
    v_perdedor := case when d.equipo_que_acerto = d.equipo_a then d.equipo_b else d.equipo_a end;
    v_cambios := v_cambios || aplicar_cambio(d.equipo_que_acerto, 0.5, 0, 1, 'acierto');
    select respondida_por into v_amigo from respuestas
     where duelo_id = d.id and equipo_id = d.equipo_que_acerto;
    if v_amigo is not null then
      v_cambios := v_cambios || aplicar_cambio(v_amigo, 0.5, 0, 1, 'ayuda_amigo');
    end if;
    v_cambios := v_cambios || aplicar_cambio(v_perdedor, 0, -1, 0, 'pierde_vida');
    v_desenlace := format('Equipo %s acierta. Equipo %s pierde una vida.', d.equipo_que_acerto, v_perdedor);
  else
    v_cambios := v_cambios || aplicar_cambio(d.equipo_a, 0, -1, 0, 'pierde_vida');
    v_cambios := v_cambios || aplicar_cambio(d.equipo_b, 0, -1, 0, 'pierde_vida');
    if v_resp_a.id is null and v_resp_b.id is null then
      v_desenlace := 'Nadie respondió a tiempo. Ambos equipos pierden una vida.';
    elsif v_resp_a.id is not null and v_resp_b.id is not null then
      v_desenlace := format('Equipo %s y Equipo %s fallaron. Ambos pierden una vida.', d.equipo_a, d.equipo_b);
    elsif v_resp_a.id is not null then
      v_desenlace := format('Equipo %s falló y Equipo %s no respondió. Ambos pierden una vida.', d.equipo_a, d.equipo_b);
    else
      v_desenlace := format('Equipo %s falló y Equipo %s no respondió. Ambos pierden una vida.', d.equipo_b, d.equipo_a);
    end if;
  end if;

  -- Décimas para los votantes del público que eligieron la opción correcta
  for v_voto in
    select equipo_votante from votos_publico
     where duelo_id = d.id and opcion = v_correcta
     order by id
  loop
    v_cambios := v_cambios || aplicar_cambio(v_voto.equipo_votante, 0.5, 0, 1, 'voto_publico');
  end loop;

  if (select vidas from equipos where id = d.equipo_a) = 0 then
    v_eliminados := v_eliminados || format(' Equipo %s queda eliminado.', d.equipo_a);
  end if;
  if (select vidas from equipos where id = d.equipo_b) = 0 then
    v_eliminados := v_eliminados || format(' Equipo %s queda eliminado.', d.equipo_b);
  end if;
  v_desenlace := v_desenlace || v_eliminados;

  update duelos set resuelto = true, desenlace = v_desenlace where id = d.id;
  update usos_comodin set estado = 'cerrado' where duelo_id = d.id and estado = 'activo';

  -- Escalado de dificultad: depende de la nota mínima y nunca baja
  select min(nota) into v_min from equipos;
  v_nivel_objetivo := case when v_min >= 3.0 then 3 when v_min >= 2.0 then 2 else 1 end;
  update partida set nivel_actual = greatest(nivel_actual, v_nivel_objetivo) where id = 1;

  perform registrar('duelo_resuelto', jsonb_build_object(
    'duelo', d.id, 'numero', d.numero, 'equipo_a', d.equipo_a, 'equipo_b', d.equipo_b,
    'pregunta', d.pregunta_id, 'correcta', v_correcta, 'acerto', d.equipo_que_acerto,
    'desenlace', v_desenlace, 'cambios', v_cambios));

  -- Fin de partida
  select count(*) into v_vivos from equipos where vidas > 0;
  if v_vivos = 1 then
    select id into v_ultimo from equipos where vidas > 0;
    update partida set estado = 'finalizada', ganador = v_ultimo where id = 1;
    perform registrar('partida_finalizada', jsonb_build_object('ganador', v_ultimo));
    perform guardar_resultados('finalizada');
  elsif v_vivos = 0 then
    update partida set estado = 'finalizada', empate_entre = array[d.equipo_a, d.equipo_b] where id = 1;
    perform registrar('partida_finalizada', jsonb_build_object('empate_entre', array[d.equipo_a, d.equipo_b]));
    perform guardar_resultados('finalizada');
  else
    update partida set estado = 'mostrando_resultado' where id = 1;
  end if;

  perform subir_version();
end $$;

-- Revisa que un equipo pueda usar un comodín ahora y devuelve el duelo.
create function validar_comodin(p_equipo int) returns duelos
language plpgsql security definer set search_path = public, extensions as $$
declare
  p partida;
  d duelos;
begin
  select * into p from partida where id = 1;
  if p.estado = 'votacion_publico' then
    raise exception 'El tiempo está pausado por la votación del público.';
  end if;
  if p.estado <> 'respondiendo' then
    raise exception 'Solo puedes usar comodines mientras la pregunta está abierta.';
  end if;
  select * into d from duelos where id = p.duelo_actual for update;
  if p_equipo not in (d.equipo_a, d.equipo_b) then
    raise exception 'Tu equipo no está en este duelo.';
  end if;
  if d.resuelto or d.fin_respuesta <= now() then
    raise exception 'Se acabó el tiempo.';
  end if;
  if exists (select 1 from respuestas where duelo_id = d.id and equipo_id = p_equipo) then
    raise exception 'Tu equipo ya respondió en este duelo.';
  end if;
  return d;
end $$;

revoke execute on function sesion_equipo(uuid) from public, anon, authenticated;
revoke execute on function sesion_admin(uuid) from public, anon, authenticated;
revoke execute on function registrar(text, jsonb) from public, anon, authenticated;
revoke execute on function subir_version() from public, anon, authenticated;
revoke execute on function aplicar_cambio(int, numeric, int, int, text) from public, anon, authenticated;
revoke execute on function guardar_resultados(text) from public, anon, authenticated;
revoke execute on function elegir_pregunta(int) from public, anon, authenticated;
revoke execute on function cerrar_votacion(int) from public, anon, authenticated;
revoke execute on function resolver_duelo(int) from public, anon, authenticated;
revoke execute on function validar_comodin(int) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Funciones RPC públicas: sesión y reloj
-- ---------------------------------------------------------------------

create function iniciar_sesion(p_clave text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_clave text := lower(trim(coalesce(p_clave, '')));
  v_equipo int;
  v_token uuid;
begin
  if v_clave = '' then
    raise exception 'Escribe la clave.';
  end if;

  if exists (select 1 from administrador
              where clave_hash is not null and clave_hash = crypt(v_clave, clave_hash)) then
    insert into sesiones (rol) values ('admin') returning token into v_token;
    return jsonb_build_object('token', v_token, 'rol', 'admin', 'equipo_id', null);
  end if;

  select id into v_equipo from equipos
   where clave_hash is not null and clave_hash = crypt(v_clave, clave_hash)
   order by id limit 1;
  if v_equipo is null then
    raise exception 'Clave incorrecta.';
  end if;

  -- Bloqueo para que dos ingresos simultáneos no creen dos sesiones
  perform 1 from equipos where id = v_equipo for update;
  if exists (select 1 from sesiones where equipo_id = v_equipo and rol = 'equipo') then
    raise exception 'Este equipo ya está conectado';
  end if;

  insert into sesiones (rol, equipo_id) values ('equipo', v_equipo) returning token into v_token;
  update equipos set ultimo_latido = now() where id = v_equipo;
  perform registrar('ingreso', jsonb_build_object('equipo', v_equipo));
  return jsonb_build_object('token', v_token, 'rol', 'equipo', 'equipo_id', v_equipo);
end $$;

create function latido(p_token uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  update equipos set ultimo_latido = now() where id = sesion_equipo(p_token);
end $$;

create function hora_servidor() returns timestamptz
language sql security definer set search_path = public, extensions as $$
  select clock_timestamp();
$$;

-- ---------------------------------------------------------------------
-- Vistas de estado (cada cliente pide la suya cuando cambia la versión)
-- ---------------------------------------------------------------------

create function estado_pantalla() returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  p partida;
  d duelos;
  q preguntas;
  v_votacion usos_comodin;
  v_resultado jsonb := null;
  v_pregunta jsonb := null;
begin
  select * into p from partida where id = 1;
  if p.duelo_actual is not null and p.estado <> 'sin_iniciar' then
    select * into d from duelos where id = p.duelo_actual;
    select * into q from preguntas where id = d.pregunta_id;
    if p.estado in ('respondiendo', 'votacion_publico', 'mostrando_resultado')
       or (p.estado = 'finalizada' and d.resuelto) then
      v_pregunta := jsonb_build_object('enunciado', q.enunciado, 'opciones', q.opciones, 'area', q.area);
    end if;
    if d.resuelto then
      v_resultado := jsonb_build_object('correcta', q.correcta, 'explicacion', q.explicacion,
                                        'desenlace', d.desenlace);
    end if;
    select * into v_votacion from usos_comodin
     where duelo_id = d.id and tipo = 'publico' and estado = 'activo'
     order by id desc limit 1;
  end if;

  return jsonb_build_object(
    'estado', p.estado,
    'version', p.version,
    'ganador', p.ganador,
    'empate_entre', to_jsonb(p.empate_entre),
    'duelo', case when d.id is null then null else jsonb_build_object(
      'numero', d.numero, 'equipo_a', d.equipo_a, 'equipo_b', d.equipo_b,
      'fin_respuesta', d.fin_respuesta, 'segundos_en_pausa', d.segundos_en_pausa,
      'equipo_que_fallo', d.equipo_que_fallo, 'resuelto', d.resuelto) end,
    'pregunta', v_pregunta,
    'resultado', v_resultado,
    'votacion', case when v_votacion.id is null then null
                     else jsonb_build_object('fin_votacion', v_votacion.fin_votacion) end);
end $$;

create function estado_equipo(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_equipo int := sesion_equipo(p_token);
  e equipos;
  p partida;
  d duelos;
  q preguntas;
  v_en_duelo bool := false;
  v_rival int;
  v_mi_respuesta respuestas;
  v_mi_5050 usos_comodin;
  v_mi_publico usos_comodin;
  v_mi_llamada usos_comodin;
  v_como_amigo usos_comodin;
  v_votacion usos_comodin;
  v_llamante_5050 usos_comodin;
  v_respuesta_amigo respuestas;
  v_mi_voto votos_publico;
  v_publico_resultado jsonb := null;
  v_es_votante bool := false;
  v_pregunta jsonb := null;
  v_resultado jsonb := null;
  v_equipos jsonb := null;
  v_votos_correctos int := 0;
  v_votos_emitidos int := 0;
  v_total int;
begin
  select * into e from equipos where id = v_equipo;
  select * into p from partida where id = 1;

  if p.duelo_actual is not null and p.estado <> 'sin_iniciar' then
    select * into d from duelos where id = p.duelo_actual;
    select * into q from preguntas where id = d.pregunta_id;
    v_en_duelo := v_equipo in (d.equipo_a, d.equipo_b);
    v_rival := case when v_equipo = d.equipo_a then d.equipo_b when v_equipo = d.equipo_b then d.equipo_a end;

    if v_en_duelo then
      select * into v_mi_respuesta from respuestas where duelo_id = d.id and equipo_id = v_equipo;
      select * into v_mi_5050 from usos_comodin where duelo_id = d.id and equipo_id = v_equipo and tipo = '5050';
      select * into v_mi_publico from usos_comodin where duelo_id = d.id and equipo_id = v_equipo and tipo = 'publico';
      select * into v_mi_llamada from usos_comodin where duelo_id = d.id and equipo_id = v_equipo and tipo = 'llamada';

      if v_mi_publico.id is not null and v_mi_publico.estado = 'cerrado' then
        select count(*) into v_total from votos_publico where uso_comodin_id = v_mi_publico.id;
        select jsonb_build_object(
                 'total', v_total,
                 'porcentajes', jsonb_build_object(
                   'A', coalesce(round(100.0 * count(*) filter (where opcion = 'A') / nullif(v_total, 0)), 0),
                   'B', coalesce(round(100.0 * count(*) filter (where opcion = 'B') / nullif(v_total, 0)), 0),
                   'C', coalesce(round(100.0 * count(*) filter (where opcion = 'C') / nullif(v_total, 0)), 0),
                   'D', coalesce(round(100.0 * count(*) filter (where opcion = 'D') / nullif(v_total, 0)), 0)))
          into v_publico_resultado
          from votos_publico where uso_comodin_id = v_mi_publico.id;
      end if;

      if v_mi_llamada.id is not null then
        select * into v_respuesta_amigo from respuestas
         where duelo_id = d.id and equipo_id = v_equipo and respondida_por is not null;
      end if;

      select jsonb_agg(jsonb_build_object(
               'id', eq.id, 'nombre', eq.nombre,
               'disponible', eq.id not in (d.equipo_a, d.equipo_b)
                             and not exists (select 1 from usos_comodin u
                                              where u.duelo_id = d.id and u.tipo = 'llamada'
                                                and u.estado = 'activo' and u.equipo_amigo = eq.id))
             order by eq.id)
        into v_equipos
        from equipos eq where eq.id <> v_equipo;
    else
      select * into v_como_amigo from usos_comodin
       where duelo_id = d.id and tipo = 'llamada' and equipo_amigo = v_equipo
       order by id desc limit 1;
      if v_como_amigo.id is not null then
        select * into v_llamante_5050 from usos_comodin
         where duelo_id = d.id and equipo_id = v_como_amigo.equipo_id and tipo = '5050';
        select * into v_respuesta_amigo from respuestas
         where duelo_id = d.id and equipo_id = v_como_amigo.equipo_id and respondida_por = v_equipo;
      end if;
      v_es_votante := exists (select 1 from usos_comodin where duelo_id = d.id and tipo = 'publico');
    end if;

    -- La votación activa (si hay). Los del duelo solo ven la cuenta regresiva.
    select * into v_votacion from usos_comodin
     where duelo_id = d.id and tipo = 'publico' and estado = 'activo'
     order by id desc limit 1;
    if v_votacion.id is not null and not v_en_duelo then
      select * into v_mi_voto from votos_publico
       where uso_comodin_id = v_votacion.id and equipo_votante = v_equipo;
    end if;

    if p.estado in ('respondiendo', 'votacion_publico', 'mostrando_resultado')
       or (p.estado = 'finalizada' and d.resuelto) then
      v_pregunta := jsonb_build_object('enunciado', q.enunciado, 'opciones', q.opciones, 'area', q.area);
    end if;

    if d.resuelto then
      select count(*), count(*) filter (where opcion = q.correcta)
        into v_votos_emitidos, v_votos_correctos
        from votos_publico where duelo_id = d.id and equipo_votante = v_equipo;
      v_resultado := jsonb_build_object(
        'correcta', q.correcta,
        'explicacion', q.explicacion,
        'desenlace', d.desenlace,
        'acerte', v_en_duelo and d.equipo_que_acerto = v_equipo,
        'votos_emitidos', v_votos_emitidos,
        'votos_correctos', v_votos_correctos,
        'ayude', v_como_amigo.id is not null and v_respuesta_amigo.id is not null,
        'ayuda_correcta', v_como_amigo.id is not null and v_respuesta_amigo.id is not null
                          and v_respuesta_amigo.es_correcta);
    end if;
  end if;

  return jsonb_build_object(
    'equipo', jsonb_build_object(
      'id', e.id, 'nombre', e.nombre, 'vidas', e.vidas, 'nota', e.nota, 'aciertos', e.aciertos,
      'usado_5050', e.usado_5050, 'usado_publico', e.usado_publico, 'usado_llamada', e.usado_llamada),
    'partida', jsonb_build_object(
      'estado', p.estado, 'version', p.version, 'ganador', p.ganador,
      'empate_entre', to_jsonb(p.empate_entre)),
    'duelo', case when d.id is null then null else jsonb_build_object(
      'numero', d.numero, 'equipo_a', d.equipo_a, 'equipo_b', d.equipo_b,
      'fin_respuesta', d.fin_respuesta, 'segundos_en_pausa', d.segundos_en_pausa,
      'equipo_que_fallo', d.equipo_que_fallo, 'resuelto', d.resuelto) end,
    'en_duelo', v_en_duelo,
    'rival', v_rival,
    'rival_fallo', v_en_duelo and d.equipo_que_fallo = v_rival,
    'pregunta', v_pregunta,
    'mi_respuesta', case when v_mi_respuesta.id is null then null else jsonb_build_object(
      'opcion', v_mi_respuesta.opcion, 'es_correcta', v_mi_respuesta.es_correcta,
      'respondida_por', v_mi_respuesta.respondida_por) end,
    'opciones_quitadas', to_jsonb(v_mi_5050.opciones_quitadas),
    'mi_publico', case when v_mi_publico.id is null then null else jsonb_build_object(
      'estado', v_mi_publico.estado, 'fin_votacion', v_mi_publico.fin_votacion,
      'resultado', v_publico_resultado) end,
    'mi_llamada', case when v_mi_llamada.id is null then null else jsonb_build_object(
      'equipo_amigo', v_mi_llamada.equipo_amigo, 'estado', v_mi_llamada.estado,
      'respondio', v_respuesta_amigo.id is not null) end,
    'como_amigo', case when v_como_amigo.id is null then null else jsonb_build_object(
      'llamante', v_como_amigo.equipo_id, 'estado', v_como_amigo.estado,
      'opciones_quitadas', to_jsonb(v_llamante_5050.opciones_quitadas),
      'respondi', v_respuesta_amigo.id is not null,
      'mi_opcion', v_respuesta_amigo.opcion) end,
    'es_votante', v_es_votante,
    'votacion', case when v_votacion.id is null then null else jsonb_build_object(
      'llamante', v_votacion.equipo_id, 'fin_votacion', v_votacion.fin_votacion,
      'ya_vote', v_mi_voto.id is not null, 'mi_voto', v_mi_voto.opcion) end,
    'equipos', v_equipos,
    'resultado', v_resultado);
end $$;

create function estado_admin(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  p partida;
  d duelos;
  q preguntas;
begin
  perform sesion_admin(p_token);
  select * into p from partida where id = 1;
  if p.duelo_actual is not null then
    select * into d from duelos where id = p.duelo_actual;
    select * into q from preguntas where id = d.pregunta_id;
  end if;

  return jsonb_build_object(
    'partida', to_jsonb(p),
    'numero_duelos', (select count(*) from duelos),
    'duelo', case when d.id is null then null else to_jsonb(d) end,
    'pregunta', case when q.id is null then null else to_jsonb(q) end,
    'respuestas', (select coalesce(jsonb_agg(to_jsonb(r) order by r.id), '[]'::jsonb)
                     from respuestas r where r.duelo_id = d.id),
    'comodines', (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', u.id, 'equipo', u.equipo_id, 'tipo', u.tipo, 'estado', u.estado,
                    'equipo_amigo', u.equipo_amigo, 'fin_votacion', u.fin_votacion,
                    'opciones_quitadas', u.opciones_quitadas,
                    'votos', (select count(*) from votos_publico v where v.uso_comodin_id = u.id))
                    order by u.id), '[]'::jsonb)
                  from usos_comodin u where u.duelo_id = d.id),
    'equipos', (select jsonb_agg(jsonb_build_object(
                  'id', e.id, 'nombre', e.nombre, 'vidas', e.vidas, 'nota', e.nota,
                  'aciertos', e.aciertos, 'usado_5050', e.usado_5050,
                  'usado_publico', e.usado_publico, 'usado_llamada', e.usado_llamada,
                  'conectado', e.ultimo_latido is not null and e.ultimo_latido > now() - interval '25 seconds',
                  'sesion_activa', exists (select 1 from sesiones s where s.equipo_id = e.id),
                  'clave_configurada', e.clave_hash is not null)
                  order by e.id) from equipos e),
    'preguntas', jsonb_build_object(
      'disponibles', (select jsonb_build_object(
                        '1', count(*) filter (where nivel = 1 and usada_en is null),
                        '2', count(*) filter (where nivel = 2 and usada_en is null),
                        '3', count(*) filter (where nivel = 3 and usada_en is null)) from preguntas),
      'total', (select jsonb_build_object(
                  '1', count(*) filter (where nivel = 1),
                  '2', count(*) filter (where nivel = 2),
                  '3', count(*) filter (where nivel = 3)) from preguntas)),
    'historial', (select coalesce(jsonb_agg(x order by x.id desc), '[]'::jsonb) from
                   (select id, momento, tipo, detalle from historial order by id desc limit 20) x),
    'copias', (select coalesce(jsonb_agg(c order by c.id desc), '[]'::jsonb) from
                (select id, guardado_en, motivo, datos -> 'equipos' as equipos
                   from resultados_guardados order by id desc limit 10) c),
    'hora', clock_timestamp());
end $$;

-- ---------------------------------------------------------------------
-- Acciones de los equipos
-- ---------------------------------------------------------------------

create function responder(p_token uuid, p_opcion text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_equipo int := sesion_equipo(p_token);
  v_opcion text := upper(trim(coalesce(p_opcion, '')));
  p partida;
  d duelos;
  v_llamada usos_comodin;
  v_por int;
  v_amigo int;
  v_correcta bool;
  v_quitadas text[];
begin
  if v_opcion not in ('A', 'B', 'C', 'D') then
    raise exception 'Opción no válida.';
  end if;

  select * into p from partida where id = 1 for update;
  if p.estado = 'votacion_publico' then
    raise exception 'El tiempo está pausado por la votación del público.';
  end if;
  if p.estado <> 'respondiendo' then
    raise exception 'No hay una pregunta abierta en este momento.';
  end if;

  -- Bloqueo de la fila del duelo: el primero que llega es el que cuenta
  select * into d from duelos where id = p.duelo_actual for update;
  if d.resuelto then
    raise exception 'El duelo ya terminó.';
  end if;
  if d.fin_respuesta <= now() then
    raise exception 'Se acabó el tiempo.';
  end if;

  if v_equipo in (d.equipo_a, d.equipo_b) then
    select * into v_llamada from usos_comodin
     where duelo_id = d.id and equipo_id = v_equipo and tipo = 'llamada' and estado = 'activo';
    if v_llamada.id is not null then
      raise exception 'Tu llamada está activa: responde el Equipo %.', v_llamada.equipo_amigo;
    end if;
    v_por := v_equipo;
  else
    select * into v_llamada from usos_comodin
     where duelo_id = d.id and tipo = 'llamada' and estado = 'activo' and equipo_amigo = v_equipo;
    if v_llamada.id is null then
      raise exception 'Tu equipo no está en este duelo.';
    end if;
    v_por := v_llamada.equipo_id;
    v_amigo := v_equipo;
  end if;

  if exists (select 1 from respuestas where duelo_id = d.id and equipo_id = v_por) then
    raise exception 'Este equipo ya respondió en este duelo.';
  end if;

  select opciones_quitadas into v_quitadas from usos_comodin
   where duelo_id = d.id and equipo_id = v_por and tipo = '5050';
  if v_quitadas is not null and v_opcion = any (v_quitadas) then
    raise exception 'Esa opción fue eliminada por el 50:50.';
  end if;

  select correcta = v_opcion into v_correcta from preguntas where id = d.pregunta_id;

  insert into respuestas (duelo_id, equipo_id, opcion, es_correcta, momento, respondida_por)
  values (d.id, v_por, v_opcion, v_correcta, now(), v_amigo);

  if v_llamada.id is not null and v_amigo is not null then
    update usos_comodin set estado = 'cerrado' where id = v_llamada.id;
  end if;

  perform registrar('respuesta', jsonb_build_object(
    'duelo', d.id, 'equipo', v_por, 'opcion', v_opcion, 'es_correcta', v_correcta,
    'respondida_por', v_amigo));

  if v_correcta then
    update duelos set equipo_que_acerto = v_por where id = d.id;
    perform resolver_duelo(d.id);
  elsif (select count(*) from respuestas where duelo_id = d.id) >= 2 then
    perform resolver_duelo(d.id);
  else
    -- Falló el primero: no bloquea, el otro puede responder con el tiempo que quede
    update duelos set equipo_que_fallo = v_por where id = d.id;
    perform subir_version();
  end if;

  return jsonb_build_object('ok', true, 'es_correcta', v_correcta);
end $$;

create function usar_5050(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_equipo int := sesion_equipo(p_token);
  d duelos;
  v_quitadas text[];
begin
  perform 1 from partida where id = 1 for update;
  d := validar_comodin(v_equipo);
  if (select usado_5050 from equipos where id = v_equipo) then
    raise exception 'Ya usaste el 50:50 en esta partida.';
  end if;

  select array_agg(x.op order by x.op) into v_quitadas from (
    select op from unnest(array['A', 'B', 'C', 'D']) as op, preguntas q
     where q.id = d.pregunta_id and op <> q.correcta
     order by random() limit 2) x;

  insert into usos_comodin (duelo_id, equipo_id, tipo, opciones_quitadas, estado)
  values (d.id, v_equipo, '5050', v_quitadas, 'cerrado');
  update equipos set usado_5050 = true where id = v_equipo;
  perform registrar('comodin', jsonb_build_object('duelo', d.id, 'equipo', v_equipo, 'tipo', '5050',
                                                  'opciones_quitadas', v_quitadas));
  perform subir_version();
  return jsonb_build_object('ok', true, 'opciones_quitadas', v_quitadas);
end $$;

create function usar_publico(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_equipo int := sesion_equipo(p_token);
  p partida;
  d duelos;
  v_restantes numeric;
begin
  select * into p from partida where id = 1 for update;
  d := validar_comodin(v_equipo);
  if (select usado_publico from equipos where id = v_equipo) then
    raise exception 'Ya usaste el comodín del público en esta partida.';
  end if;

  -- Se pausa el cronómetro guardando los segundos que quedan
  v_restantes := greatest(0, extract(epoch from d.fin_respuesta - now()));
  update duelos set segundos_en_pausa = v_restantes, fin_respuesta = null where id = d.id;
  insert into usos_comodin (duelo_id, equipo_id, tipo, fin_votacion, estado)
  values (d.id, v_equipo, 'publico', now() + make_interval(secs => p.segundos_votacion), 'activo');
  update equipos set usado_publico = true where id = v_equipo;
  update partida set estado = 'votacion_publico' where id = 1;
  perform registrar('comodin', jsonb_build_object('duelo', d.id, 'equipo', v_equipo, 'tipo', 'publico',
                                                  'segundos_en_pausa', v_restantes));
  perform subir_version();
  return jsonb_build_object('ok', true);
end $$;

create function votar_publico(p_token uuid, p_opcion text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_equipo int := sesion_equipo(p_token);
  v_opcion text := upper(trim(coalesce(p_opcion, '')));
  p partida;
  d duelos;
  v_uso usos_comodin;
  v_votos int;
begin
  if v_opcion not in ('A', 'B', 'C', 'D') then
    raise exception 'Opción no válida.';
  end if;
  select * into p from partida where id = 1 for update;
  if p.estado <> 'votacion_publico' then
    raise exception 'No hay una votación abierta.';
  end if;
  select * into d from duelos where id = p.duelo_actual;
  if v_equipo in (d.equipo_a, d.equipo_b) then
    raise exception 'Los equipos del duelo no votan.';
  end if;
  select * into v_uso from usos_comodin
   where duelo_id = d.id and tipo = 'publico' and estado = 'activo'
   order by id desc limit 1 for update;
  if v_uso.id is null or v_uso.fin_votacion <= now() then
    raise exception 'La votación ya se cerró.';
  end if;
  if exists (select 1 from votos_publico where uso_comodin_id = v_uso.id and equipo_votante = v_equipo) then
    raise exception 'Tu equipo ya votó.';
  end if;

  insert into votos_publico (duelo_id, uso_comodin_id, equipo_votante, opcion)
  values (d.id, v_uso.id, v_equipo, v_opcion);
  perform registrar('voto', jsonb_build_object('duelo', d.id, 'equipo', v_equipo, 'opcion', v_opcion));

  -- Si ya votaron todos los que no están en el duelo, se cierra antes
  select count(*) into v_votos from votos_publico where uso_comodin_id = v_uso.id;
  if v_votos >= (select count(*) from equipos where id not in (d.equipo_a, d.equipo_b)) then
    perform cerrar_votacion(v_uso.id);
  else
    perform subir_version();
  end if;
  return jsonb_build_object('ok', true);
end $$;

create function usar_llamada(p_token uuid, p_equipo_amigo int) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_equipo int := sesion_equipo(p_token);
  p partida;
  d duelos;
begin
  select * into p from partida where id = 1 for update;
  d := validar_comodin(v_equipo);
  if (select usado_llamada from equipos where id = v_equipo) then
    raise exception 'Ya usaste la llamada a un amigo en esta partida.';
  end if;
  if p_equipo_amigo is null or p_equipo_amigo not between 1 and 9
     or p_equipo_amigo in (d.equipo_a, d.equipo_b) then
    raise exception 'Elige un equipo que no esté en el duelo.';
  end if;
  if exists (select 1 from usos_comodin
              where tipo = 'llamada' and estado = 'activo' and equipo_amigo = p_equipo_amigo) then
    raise exception 'El Equipo % ya está ayudando en otra llamada. Elige otro equipo.', p_equipo_amigo;
  end if;

  update duelos set fin_respuesta = fin_respuesta + make_interval(secs => p.segundos_llamada)
   where id = d.id;
  insert into usos_comodin (duelo_id, equipo_id, tipo, equipo_amigo, estado)
  values (d.id, v_equipo, 'llamada', p_equipo_amigo, 'activo');
  update equipos set usado_llamada = true where id = v_equipo;
  perform registrar('comodin', jsonb_build_object('duelo', d.id, 'equipo', v_equipo, 'tipo', 'llamada',
                                                  'equipo_amigo', p_equipo_amigo));
  perform subir_version();
  return jsonb_build_object('ok', true);
end $$;

-- Idempotente: solo actúa si el tiempo ya venció y nada se ha resuelto.
create function verificar_tiempos() returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare
  p partida;
  d duelos;
  v_uso usos_comodin;
begin
  -- Revisión rápida sin bloquear, para no frenar a nadie si no hay nada que hacer
  select * into p from partida where id = 1;
  if p.estado not in ('respondiendo', 'votacion_publico') or p.duelo_actual is null then
    return false;
  end if;
  if p.estado = 'respondiendo' and not exists (
       select 1 from duelos where id = p.duelo_actual and not resuelto and fin_respuesta <= now()) then
    return false;
  end if;
  if p.estado = 'votacion_publico' and not exists (
       select 1 from usos_comodin where duelo_id = p.duelo_actual and tipo = 'publico'
                                    and estado = 'activo' and fin_votacion <= now()) then
    return false;
  end if;

  select * into p from partida where id = 1 for update;
  if p.estado = 'respondiendo' then
    select * into d from duelos where id = p.duelo_actual for update;
    if not d.resuelto and d.fin_respuesta <= now() then
      perform registrar('tiempo_agotado', jsonb_build_object('duelo', d.id));
      perform resolver_duelo(d.id);
      return true;
    end if;
  elsif p.estado = 'votacion_publico' then
    select * into v_uso from usos_comodin
     where duelo_id = p.duelo_actual and tipo = 'publico' and estado = 'activo'
     order by id desc limit 1;
    if v_uso.id is not null and v_uso.fin_votacion <= now() then
      perform cerrar_votacion(v_uso.id);
      return true;
    end if;
  end if;
  return false;
end $$;

-- ---------------------------------------------------------------------
-- Acciones del administrador (Equipo 10)
-- ---------------------------------------------------------------------

create function admin_siguiente_duelo(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  p partida;
  v_vivos int[];
  v_pregunta text;
  v_numero int;
  v_duelo int;
begin
  perform sesion_admin(p_token);
  select * into p from partida where id = 1 for update;
  if p.estado not in ('sin_iniciar', 'mostrando_resultado') then
    raise exception 'Solo puedes sortear un duelo al inicio o después de mostrar un resultado.';
  end if;

  select array_agg(id order by random()) into v_vivos from equipos where vidas > 0;
  if coalesce(array_length(v_vivos, 1), 0) < 2 then
    raise exception 'No hay suficientes equipos vivos para un duelo.';
  end if;

  v_pregunta := elegir_pregunta(p.nivel_actual);
  update preguntas set usada_en = now() where id = v_pregunta;
  select coalesce(max(numero), 0) + 1 into v_numero from duelos;

  insert into duelos (numero, equipo_a, equipo_b, pregunta_id)
  values (v_numero, v_vivos[1], v_vivos[2], v_pregunta)
  returning id into v_duelo;

  update partida set estado = 'presentando_duelo', duelo_actual = v_duelo where id = 1;
  perform registrar('duelo_sorteado', jsonb_build_object(
    'duelo', v_duelo, 'numero', v_numero, 'equipo_a', v_vivos[1], 'equipo_b', v_vivos[2],
    'pregunta', v_pregunta, 'nivel', p.nivel_actual));
  perform subir_version();
  return jsonb_build_object('ok', true, 'duelo', v_duelo, 'equipo_a', v_vivos[1], 'equipo_b', v_vivos[2]);
end $$;

create function admin_lanzar_pregunta(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  p partida;
begin
  perform sesion_admin(p_token);
  select * into p from partida where id = 1 for update;
  if p.estado <> 'presentando_duelo' then
    raise exception 'Primero sortea un duelo con "Siguiente duelo".';
  end if;
  update duelos set fin_respuesta = now() + make_interval(secs => p.segundos_respuesta)
   where id = p.duelo_actual;
  update partida set estado = 'respondiendo' where id = 1;
  perform registrar('pregunta_lanzada', jsonb_build_object('duelo', p.duelo_actual));
  perform subir_version();
  return jsonb_build_object('ok', true);
end $$;

create function admin_finalizar(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  p partida;
begin
  perform sesion_admin(p_token);
  select * into p from partida where id = 1 for update;
  if p.estado = 'finalizada' then
    raise exception 'La partida ya está finalizada.';
  end if;
  update usos_comodin set estado = 'cerrado' where estado = 'activo';
  update partida set estado = 'finalizada' where id = 1;
  perform registrar('partida_finalizada', jsonb_build_object('manual', true));
  perform guardar_resultados('finalizada');
  perform subir_version();
  return jsonb_build_object('ok', true);
end $$;

create function admin_nueva_partida(p_token uuid, p_confirmacion text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform sesion_admin(p_token);
  if trim(coalesce(p_confirmacion, '')) <> 'REINICIAR' then
    raise exception 'Para reiniciar escribe REINICIAR.';
  end if;
  perform 1 from partida where id = 1 for update;

  -- Copia de seguridad de las notas (y del historial) antes de borrar
  perform guardar_resultados('antes_de_reiniciar');

  update partida
     set estado = 'sin_iniciar', nivel_actual = 1, duelo_actual = null,
         ganador = null, empate_entre = null
   where id = 1;
  delete from votos_publico where true;
  delete from usos_comodin where true;
  delete from respuestas where true;
  delete from duelos where true;
  delete from historial where true;
  update equipos
     set vidas = 3, nota = 1.0, aciertos = 0,
         usado_5050 = false, usado_publico = false, usado_llamada = false
   where true;
  update preguntas set usada_en = null where usada_en is not null;
  perform registrar('nueva_partida', '{}'::jsonb);
  perform subir_version();
  return jsonb_build_object('ok', true);
end $$;

create function admin_cargar_preguntas(p_token uuid, p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_lista jsonb;
  v_item jsonb;
  v_indice int := 0;
  v_errores jsonb := '[]'::jsonb;
  v_errores_item text[];
  v_vistos text[] := '{}';
  v_id text;
  v_nivel int;
  v_area text;
  v_areas text[] := array['Integración', 'Alcance', 'Recursos', 'Comunicaciones',
                          'Riesgos', 'Adquisiciones', 'Interesados'];
  v_area_canonica text;
  v_correcta text;
  v_claves text[];
  v_cargadas int := 0;
  v_por_nivel jsonb := '{"1": 0, "2": 0, "3": 0}'::jsonb;
  v_por_area jsonb := '{}'::jsonb;
begin
  perform sesion_admin(p_token);
  if jsonb_typeof(p_datos) = 'array' then
    v_lista := p_datos;
  elsif jsonb_typeof(p_datos) = 'object' and jsonb_typeof(p_datos -> 'preguntas') = 'array' then
    v_lista := p_datos -> 'preguntas';
  else
    raise exception 'El archivo debe tener la forma {"preguntas": [ ... ]}.';
  end if;

  for v_item in select value from jsonb_array_elements(v_lista)
  loop
    v_indice := v_indice + 1;
    v_errores_item := '{}';
    v_id := null;
    v_nivel := null;
    v_area_canonica := null;

    if jsonb_typeof(v_item) <> 'object' then
      v_errores := v_errores || jsonb_build_object('indice', v_indice, 'id', null,
                                                   'errores', jsonb_build_array('No es un objeto.'));
      continue;
    end if;

    v_id := trim(coalesce(v_item ->> 'id', ''));
    if v_id = '' then
      v_errores_item := array_append(v_errores_item, 'Falta el id.'::text);
    elsif v_id = any (v_vistos) then
      v_errores_item := array_append(v_errores_item, 'El id está repetido en el archivo.'::text);
    end if;

    if jsonb_typeof(v_item -> 'nivel') = 'number' and (v_item ->> 'nivel') in ('1', '2', '3') then
      v_nivel := (v_item ->> 'nivel')::int;
    else
      v_errores_item := array_append(v_errores_item, 'El nivel debe ser 1, 2 o 3.'::text);
    end if;

    v_area := lower(translate(trim(coalesce(v_item ->> 'area', '')), 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou'));
    select a into v_area_canonica from unnest(v_areas) as a
     where lower(translate(a, 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou')) = v_area;
    if v_area_canonica is null then
      v_errores_item := array_append(v_errores_item, ('El área debe ser una de: ' || array_to_string(v_areas, ', ') || '.')::text);
    end if;

    if trim(coalesce(v_item ->> 'enunciado', '')) = '' then
      v_errores_item := array_append(v_errores_item, 'Falta el enunciado.'::text);
    end if;

    if jsonb_typeof(v_item -> 'opciones') = 'object' then
      select array_agg(k order by k) into v_claves from jsonb_object_keys(v_item -> 'opciones') as k;
      if v_claves is distinct from array['A', 'B', 'C', 'D'] then
        v_errores_item := array_append(v_errores_item, 'Las opciones deben ser exactamente A, B, C y D.'::text);
      elsif exists (select 1 from jsonb_each(v_item -> 'opciones') o
                     where jsonb_typeof(o.value) <> 'string' or trim(o.value #>> '{}') = '') then
        v_errores_item := array_append(v_errores_item, 'Ninguna opción puede estar vacía.'::text);
      end if;
    else
      v_errores_item := array_append(v_errores_item, 'Faltan las opciones A, B, C y D.'::text);
    end if;

    v_correcta := upper(trim(coalesce(v_item ->> 'correcta', '')));
    if v_correcta not in ('A', 'B', 'C', 'D') then
      v_errores_item := array_append(v_errores_item, 'La respuesta correcta debe ser A, B, C o D.'::text);
    end if;

    if trim(coalesce(v_item ->> 'explicacion', '')) = '' then
      v_errores_item := array_append(v_errores_item, 'Falta la explicación.'::text);
    elsif char_length(trim(v_item ->> 'explicacion')) > 250 then
      v_errores_item := array_append(v_errores_item, 'La explicación es muy larga (máximo unos 200 caracteres).'::text);
    end if;

    if v_id <> '' then
      v_vistos := v_vistos || v_id;
    end if;

    if array_length(v_errores_item, 1) > 0 then
      v_errores := v_errores || jsonb_build_object('indice', v_indice, 'id', nullif(v_id, ''),
                                                   'errores', to_jsonb(v_errores_item));
      continue;
    end if;

    insert into preguntas (id, nivel, area, enunciado, opciones, correcta, explicacion)
    values (v_id, v_nivel, v_area_canonica, trim(v_item ->> 'enunciado'),
            jsonb_build_object('A', trim(v_item -> 'opciones' ->> 'A'), 'B', trim(v_item -> 'opciones' ->> 'B'),
                               'C', trim(v_item -> 'opciones' ->> 'C'), 'D', trim(v_item -> 'opciones' ->> 'D')),
            v_correcta, trim(v_item ->> 'explicacion'))
    on conflict (id) do update
      set nivel = excluded.nivel, area = excluded.area, enunciado = excluded.enunciado,
          opciones = excluded.opciones, correcta = excluded.correcta, explicacion = excluded.explicacion;

    v_cargadas := v_cargadas + 1;
    v_por_nivel := jsonb_set(v_por_nivel, array[v_nivel::text], to_jsonb((v_por_nivel ->> v_nivel::text)::int + 1));
    v_por_area := jsonb_set(v_por_area, array[v_area_canonica],
                            to_jsonb(coalesce((v_por_area ->> v_area_canonica)::int, 0) + 1));
  end loop;

  perform registrar('preguntas_cargadas', jsonb_build_object(
    'cargadas', v_cargadas, 'con_errores', jsonb_array_length(v_errores)));
  perform subir_version();
  return jsonb_build_object('cargadas', v_cargadas, 'por_nivel', v_por_nivel,
                            'por_area', v_por_area, 'errores', v_errores);
end $$;

create function admin_ajustar_equipo(p_token uuid, p_equipo int, p_vidas int, p_nota numeric) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  antes equipos;
  v_nota numeric := round(p_nota, 1);
begin
  perform sesion_admin(p_token);
  perform 1 from partida where id = 1 for update;
  select * into antes from equipos where id = p_equipo for update;
  if antes.id is null then
    raise exception 'Ese equipo no existe.';
  end if;
  if p_vidas is null or p_vidas < 0 or p_vidas > 9 then
    raise exception 'Las vidas deben estar entre 0 y 9.';
  end if;
  if v_nota is null or v_nota < 0 or v_nota > 5 then
    raise exception 'La nota debe estar entre 0.0 y 5.0.';
  end if;
  update equipos set vidas = p_vidas, nota = v_nota where id = p_equipo;
  perform registrar('ajuste_manual', jsonb_build_object(
    'equipo', p_equipo, 'vidas_antes', antes.vidas, 'vidas_despues', p_vidas,
    'nota_antes', antes.nota, 'nota_despues', v_nota));
  perform subir_version();
  return jsonb_build_object('ok', true);
end $$;

create function admin_liberar_sesion(p_token uuid, p_equipo int) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_borradas int;
begin
  perform sesion_admin(p_token);
  delete from sesiones where equipo_id = p_equipo and rol = 'equipo';
  get diagnostics v_borradas = row_count;
  update equipos set ultimo_latido = null where id = p_equipo;
  perform registrar('sesion_liberada', jsonb_build_object('equipo', p_equipo, 'sesiones', v_borradas));
  perform subir_version();
  return jsonb_build_object('ok', true, 'sesiones_borradas', v_borradas);
end $$;

-- Permite bajar los tiempos para pruebas. En producción: 60 / 60 / 20.
create function admin_configurar_tiempos(p_token uuid, p_respuesta int, p_votacion int, p_llamada int)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform sesion_admin(p_token);
  if p_respuesta not between 1 and 600 or p_votacion not between 1 and 600
     or p_llamada not between 0 and 600 then
    raise exception 'Tiempos fuera de rango.';
  end if;
  update partida
     set segundos_respuesta = p_respuesta, segundos_votacion = p_votacion, segundos_llamada = p_llamada
   where id = 1;
  perform registrar('tiempos_configurados', jsonb_build_object(
    'respuesta', p_respuesta, 'votacion', p_votacion, 'llamada', p_llamada));
  perform subir_version();
  return jsonb_build_object('ok', true);
end $$;

create function admin_exportar(p_token uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  p partida;
begin
  perform sesion_admin(p_token);
  select * into p from partida where id = 1;
  return jsonb_build_object(
    'notas', (select jsonb_agg(jsonb_build_object(
                'equipo', e.nombre, 'nota', e.nota, 'vidas', e.vidas, 'aciertos', e.aciertos,
                'estado', case
                            when p.estado = 'finalizada' and p.ganador = e.id then 'Ganador'
                            when p.estado = 'finalizada' and e.id = any (coalesce(p.empate_entre, '{}')) then 'Empate'
                            when e.vidas > 0 then 'Vivo'
                            else 'Eliminado' end)
                order by e.id) from equipos e),
    'historial', (select coalesce(jsonb_agg(jsonb_build_object(
                    'momento', h.momento, 'tipo', h.tipo, 'detalle', h.detalle) order by h.id), '[]'::jsonb)
                  from historial h));
end $$;

-- Las funciones RPC sí se pueden llamar con la clave anon (validan el token adentro)
grant execute on function iniciar_sesion(text) to anon, authenticated;
grant execute on function latido(uuid) to anon, authenticated;
grant execute on function hora_servidor() to anon, authenticated;
grant execute on function estado_pantalla() to anon, authenticated;
grant execute on function estado_equipo(uuid) to anon, authenticated;
grant execute on function estado_admin(uuid) to anon, authenticated;
grant execute on function responder(uuid, text) to anon, authenticated;
grant execute on function usar_5050(uuid) to anon, authenticated;
grant execute on function usar_publico(uuid) to anon, authenticated;
grant execute on function votar_publico(uuid, text) to anon, authenticated;
grant execute on function usar_llamada(uuid, int) to anon, authenticated;
grant execute on function verificar_tiempos() to anon, authenticated;
grant execute on function admin_siguiente_duelo(uuid) to anon, authenticated;
grant execute on function admin_lanzar_pregunta(uuid) to anon, authenticated;
grant execute on function admin_finalizar(uuid) to anon, authenticated;
grant execute on function admin_nueva_partida(uuid, text) to anon, authenticated;
grant execute on function admin_cargar_preguntas(uuid, jsonb) to anon, authenticated;
grant execute on function admin_ajustar_equipo(uuid, int, int, numeric) to anon, authenticated;
grant execute on function admin_liberar_sesion(uuid, int) to anon, authenticated;
grant execute on function admin_configurar_tiempos(uuid, int, int, int) to anon, authenticated;
grant execute on function admin_exportar(uuid) to anon, authenticated;
