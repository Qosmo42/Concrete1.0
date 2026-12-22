-- Generado por scripts/generar-transiciones.ts desde packages/shared (TRANSICIONES_CONSULTA).
insert into consulta_transiciones_validas (desde, hasta) values
  ('nueva', 'en_atencion'),
  ('nueva', 'derivada'),
  ('en_atencion', 'esperando_afiliado'),
  ('en_atencion', 'derivada'),
  ('en_atencion', 'resuelta'),
  ('derivada', 'respuesta_area'),
  ('derivada', 'escalada'),
  ('escalada', 'derivada'),
  ('escalada', 'en_atencion'),
  ('respuesta_area', 'esperando_afiliado'),
  ('respuesta_area', 'resuelta'),
  ('respuesta_area', 'derivada'),
  ('respuesta_area', 'en_atencion'),
  ('esperando_afiliado', 'en_atencion'),
  ('esperando_afiliado', 'cerrada'),
  ('resuelta', 'en_atencion'),
  ('resuelta', 'cerrada');
