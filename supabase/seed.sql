-- SOLO PARA PRUEBAS EN LOCAL. Nunca ejecutar en el Supabase de producción.
-- Claves de prueba: EQUIPO1 ... EQUIPO9 y ADMIN.

update equipos set clave_hash = crypt(lower('EQUIPO' || id), gen_salt('bf'));
update administrador set clave_hash = crypt(lower('ADMIN'), gen_salt('bf')) where id = 1;

-- Las 3 preguntas de preguntas.ejemplo.json, repetidas 10 veces cada una (30 en total).
insert into preguntas (id, nivel, area, enunciado, opciones, correcta, explicacion)
select base.id || '-' || lpad(n::text, 2, '0'), base.nivel, base.area,
       base.enunciado || ' (copia ' || n || ')', base.opciones, base.correcta, base.explicacion
from (values
  ('ALC-001', 1, 'Alcance',
   '¿Qué documento descompone jerárquicamente el trabajo total del proyecto en entregables?',
   '{"A": "Acta de constitución", "B": "Estructura de Desglose del Trabajo (EDT)", "C": "Registro de riesgos", "D": "Matriz RACI"}'::jsonb,
   'B', 'La EDT (WBS) divide el alcance en paquetes de trabajo más pequeños y manejables.'),
  ('RIE-001', 2, 'Riesgos',
   '¿Qué estrategia de respuesta a una amenaza traslada su impacto a un tercero, por ejemplo con un seguro?',
   '{"A": "Evitar", "B": "Mitigar", "C": "Transferir", "D": "Aceptar"}'::jsonb,
   'C', 'Transferir pasa la responsabilidad y el impacto del riesgo a un tercero, como una aseguradora.'),
  ('ADQ-001', 3, 'Adquisiciones',
   '¿Qué tipo de contrato traslada más riesgo de costos al vendedor?',
   '{"A": "Precio fijo cerrado", "B": "Costo más honorarios fijos", "C": "Tiempo y materiales", "D": "Costo más honorarios por incentivos"}'::jsonb,
   'A', 'En el precio fijo cerrado el vendedor asume los sobrecostos, porque el precio pactado no cambia.')
) as base (id, nivel, area, enunciado, opciones, correcta, explicacion),
generate_series(1, 10) as n;
