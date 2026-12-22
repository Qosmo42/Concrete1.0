-- Seguridad: roles, privilegios, RLS forzada, funciones de resolución y trigger de transiciones.
-- Roles de ejecución (ninguno tiene BYPASSRLS ni es superusuario):
--   app         API, worker, tareas y exportes. Solo ve su organización (app.org_id).
--   auth        Better Auth: usuarios y sesiones (tablas sin org_id).
--   plataforma  Alta de organizaciones. Nunca desde un pedido de usuario.
--   definidor   Sin login. Dueño de las funciones SECURITY DEFINER; solo lee tres tablas.
-- Las contraseñas de los roles con login las fija `pnpm db:migrate` desde el entorno.
create extension if not exists pgcrypto
--> statement-breakpoint
do $$
declare rol text;
begin
  foreach rol in array array['app', 'auth', 'plataforma'] loop
    if not exists (select 1 from pg_roles where rolname = rol) then
      execute format('create role %I login nosuperuser nobypassrls nocreatedb nocreaterole noinherit', rol);
    end if;
  end loop;
  if not exists (select 1 from pg_roles where rolname = 'definidor') then
    create role definidor nologin nosuperuser nobypassrls nocreatedb nocreaterole noinherit;
  end if;
end $$
--> statement-breakpoint
create function org_actual() returns uuid
language sql stable
as $$ select nullif(current_setting('app.org_id', true), '')::uuid $$
--> statement-breakpoint
revoke all on function org_actual() from public
--> statement-breakpoint
grant execute on function org_actual() to app
--> statement-breakpoint
grant usage on schema public to app, auth, plataforma, definidor
--> statement-breakpoint
revoke all on all tables in schema public from public
--> statement-breakpoint
alter table afiliados enable row level security
--> statement-breakpoint
alter table afiliados force row level security
--> statement-breakpoint
create policy org_aislada on afiliados for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on afiliados to app
--> statement-breakpoint
alter table afiliados_historial enable row level security
--> statement-breakpoint
alter table afiliados_historial force row level security
--> statement-breakpoint
create policy org_aislada on afiliados_historial for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on afiliados_historial to app
--> statement-breakpoint
alter table importaciones enable row level security
--> statement-breakpoint
alter table importaciones force row level security
--> statement-breakpoint
create policy org_aislada on importaciones for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on importaciones to app
--> statement-breakpoint
alter table adjuntos enable row level security
--> statement-breakpoint
alter table adjuntos force row level security
--> statement-breakpoint
create policy org_aislada on adjuntos for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on adjuntos to app
--> statement-breakpoint
alter table consultas enable row level security
--> statement-breakpoint
alter table consultas force row level security
--> statement-breakpoint
create policy org_aislada on consultas for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on consultas to app
--> statement-breakpoint
alter table conversaciones enable row level security
--> statement-breakpoint
alter table conversaciones force row level security
--> statement-breakpoint
create policy org_aislada on conversaciones for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on conversaciones to app
--> statement-breakpoint
alter table derivaciones enable row level security
--> statement-breakpoint
alter table derivaciones force row level security
--> statement-breakpoint
create policy org_aislada on derivaciones for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on derivaciones to app
--> statement-breakpoint
alter table mensajes enable row level security
--> statement-breakpoint
alter table mensajes force row level security
--> statement-breakpoint
create policy org_aislada on mensajes for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on mensajes to app
--> statement-breakpoint
alter table notas enable row level security
--> statement-breakpoint
alter table notas force row level security
--> statement-breakpoint
create policy org_aislada on notas for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on notas to app
--> statement-breakpoint
alter table transiciones_consulta enable row level security
--> statement-breakpoint
alter table transiciones_consulta force row level security
--> statement-breakpoint
create policy org_aislada on transiciones_consulta for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on transiciones_consulta to app
--> statement-breakpoint
alter table aviso_destinatarios enable row level security
--> statement-breakpoint
alter table aviso_destinatarios force row level security
--> statement-breakpoint
create policy org_aislada on aviso_destinatarios for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on aviso_destinatarios to app
--> statement-breakpoint
alter table avisos enable row level security
--> statement-breakpoint
alter table avisos force row level security
--> statement-breakpoint
create policy org_aislada on avisos for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on avisos to app
--> statement-breakpoint
alter table plantillas enable row level security
--> statement-breakpoint
alter table plantillas force row level security
--> statement-breakpoint
create policy org_aislada on plantillas for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on plantillas to app
--> statement-breakpoint
alter table publicaciones_canal enable row level security
--> statement-breakpoint
alter table publicaciones_canal force row level security
--> statement-breakpoint
create policy org_aislada on publicaciones_canal for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on publicaciones_canal to app
--> statement-breakpoint
alter table uso_mensajeria enable row level security
--> statement-breakpoint
alter table uso_mensajeria force row level security
--> statement-breakpoint
create policy org_aislada on uso_mensajeria for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on uso_mensajeria to app
--> statement-breakpoint
alter table areas enable row level security
--> statement-breakpoint
alter table areas force row level security
--> statement-breakpoint
create policy org_aislada on areas for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on areas to app
--> statement-breakpoint
alter table configuracion_atencion enable row level security
--> statement-breakpoint
alter table configuracion_atencion force row level security
--> statement-breakpoint
create policy org_aislada on configuracion_atencion for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on configuracion_atencion to app
--> statement-breakpoint
alter table conocimiento enable row level security
--> statement-breakpoint
alter table conocimiento force row level security
--> statement-breakpoint
create policy org_aislada on conocimiento for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on conocimiento to app
--> statement-breakpoint
alter table feriados enable row level security
--> statement-breakpoint
alter table feriados force row level security
--> statement-breakpoint
create policy org_aislada on feriados for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on feriados to app
--> statement-breakpoint
alter table horarios enable row level security
--> statement-breakpoint
alter table horarios force row level security
--> statement-breakpoint
create policy org_aislada on horarios for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on horarios to app
--> statement-breakpoint
alter table miembros enable row level security
--> statement-breakpoint
alter table miembros force row level security
--> statement-breakpoint
create policy org_aislada on miembros for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on miembros to app
--> statement-breakpoint
alter table respuestas_rapidas enable row level security
--> statement-breakpoint
alter table respuestas_rapidas force row level security
--> statement-breakpoint
create policy org_aislada on respuestas_rapidas for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on respuestas_rapidas to app
--> statement-breakpoint
alter table temas enable row level security
--> statement-breakpoint
alter table temas force row level security
--> statement-breakpoint
create policy org_aislada on temas for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on temas to app
--> statement-breakpoint
alter table textos_consentimiento enable row level security
--> statement-breakpoint
alter table textos_consentimiento force row level security
--> statement-breakpoint
create policy org_aislada on textos_consentimiento for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on textos_consentimiento to app
--> statement-breakpoint
alter table consentimientos enable row level security
--> statement-breakpoint
alter table consentimientos force row level security
--> statement-breakpoint
create policy org_lectura on consentimientos for select to app using (org_id = org_actual())
--> statement-breakpoint
create policy org_alta on consentimientos for insert to app with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert on consentimientos to app
--> statement-breakpoint
alter table contacto_etiquetas enable row level security
--> statement-breakpoint
alter table contacto_etiquetas force row level security
--> statement-breakpoint
create policy org_aislada on contacto_etiquetas for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on contacto_etiquetas to app
--> statement-breakpoint
alter table contactos enable row level security
--> statement-breakpoint
alter table contactos force row level security
--> statement-breakpoint
create policy org_aislada on contactos for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on contactos to app
--> statement-breakpoint
alter table etiquetas enable row level security
--> statement-breakpoint
alter table etiquetas force row level security
--> statement-breakpoint
create policy org_aislada on etiquetas for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on etiquetas to app
--> statement-breakpoint
alter table segmentos enable row level security
--> statement-breakpoint
alter table segmentos force row level security
--> statement-breakpoint
create policy org_aislada on segmentos for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on segmentos to app
--> statement-breakpoint
alter table validaciones enable row level security
--> statement-breakpoint
alter table validaciones force row level security
--> statement-breakpoint
create policy org_aislada on validaciones for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on validaciones to app
--> statement-breakpoint
create policy definidor_lectura on validaciones for select to definidor using (true)
--> statement-breakpoint
grant select on validaciones to definidor
--> statement-breakpoint
alter table auditoria enable row level security
--> statement-breakpoint
alter table auditoria force row level security
--> statement-breakpoint
create policy org_lectura on auditoria for select to app using (org_id = org_actual())
--> statement-breakpoint
create policy org_alta on auditoria for insert to app with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert on auditoria to app
--> statement-breakpoint
alter table cuentas_canal enable row level security
--> statement-breakpoint
alter table cuentas_canal force row level security
--> statement-breakpoint
create policy org_aislada on cuentas_canal for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on cuentas_canal to app
--> statement-breakpoint
create policy definidor_lectura on cuentas_canal for select to definidor using (true)
--> statement-breakpoint
grant select on cuentas_canal to definidor
--> statement-breakpoint
alter table envios enable row level security
--> statement-breakpoint
alter table envios force row level security
--> statement-breakpoint
create policy org_aislada on envios for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on envios to app
--> statement-breakpoint
alter table eventos_meta enable row level security
--> statement-breakpoint
alter table eventos_meta force row level security
--> statement-breakpoint
create policy org_aislada on eventos_meta for all to app using (org_id = org_actual()) with check (org_id = org_actual())
--> statement-breakpoint
grant select, insert, update, delete on eventos_meta to app
--> statement-breakpoint
alter table organizaciones enable row level security
--> statement-breakpoint
alter table organizaciones force row level security
--> statement-breakpoint
create policy org_propia_lectura on organizaciones for select to app using (id = org_actual())
--> statement-breakpoint
create policy org_propia_marca on organizaciones for update to app using (id = org_actual()) with check (id = org_actual())
--> statement-breakpoint
create policy plataforma_total on organizaciones for all to plataforma using (true) with check (true)
--> statement-breakpoint
create policy definidor_lectura on organizaciones for select to definidor using (true)
--> statement-breakpoint
grant select on organizaciones to app
--> statement-breakpoint
grant update (nombre, nombre_producto, logo_url, favicon_url, color_principal, color_acento, etiquetas_ui, zona_horaria, actualizado_en) on organizaciones to app
--> statement-breakpoint
grant select, insert, update, delete on organizaciones to plataforma
--> statement-breakpoint
grant select on organizaciones to definidor
--> statement-breakpoint
alter table usuarios enable row level security
--> statement-breakpoint
alter table usuarios force row level security
--> statement-breakpoint
alter table sesiones enable row level security
--> statement-breakpoint
alter table sesiones force row level security
--> statement-breakpoint
create policy auth_total on usuarios for all to auth using (true) with check (true)
--> statement-breakpoint
create policy auth_total on sesiones for all to auth using (true) with check (true)
--> statement-breakpoint
create policy miembros_de_la_organizacion on usuarios for select to app using (exists (select 1 from miembros m where m.usuario_id = usuarios.id))
--> statement-breakpoint
grant select, insert, update, delete on usuarios, sesiones to auth
--> statement-breakpoint
grant select (id, nombre, email, totp_activado) on usuarios to app
--> statement-breakpoint
grant select on consulta_transiciones_validas to app
--> statement-breakpoint
create function resolver_organizacion(p_clave text) returns uuid
language sql stable security definer
set search_path = pg_catalog, public
as $$
  select o.id from public.organizaciones o
  where o.estado = 'activa' and (o.slug = p_clave or o.dominio_propio = p_clave)
  limit 1
$$
--> statement-breakpoint
create function resolver_cuenta_canal(p_canal public.canal, p_id_externo text) returns uuid
language sql stable security definer
set search_path = pg_catalog, public
as $$
  select c.org_id from public.cuentas_canal c
  where c.canal = p_canal and c.id_externo = p_id_externo and c.estado = 'activa'
  limit 1
$$
--> statement-breakpoint
create function resolver_validacion(p_token_hash text)
returns table (
  org_id uuid, nombre text, nombre_producto text, logo_url text, favicon_url text,
  color_principal text, color_acento text, etiquetas_ui jsonb, zona_horaria text
)
language sql stable security definer
set search_path = pg_catalog, public
as $$
  select o.id, o.nombre, o.nombre_producto, o.logo_url, o.favicon_url,
         o.color_principal, o.color_acento, o.etiquetas_ui, o.zona_horaria
  from public.validaciones v
  join public.organizaciones o on o.id = v.org_id
  where v.token_hash = p_token_hash and o.estado = 'activa'
  limit 1
$$
--> statement-breakpoint
alter function resolver_organizacion(text) owner to definidor
--> statement-breakpoint
revoke all on function resolver_organizacion(text) from public
--> statement-breakpoint
grant execute on function resolver_organizacion(text) to app
--> statement-breakpoint
alter function resolver_cuenta_canal(public.canal, text) owner to definidor
--> statement-breakpoint
revoke all on function resolver_cuenta_canal(public.canal, text) from public
--> statement-breakpoint
grant execute on function resolver_cuenta_canal(public.canal, text) to app
--> statement-breakpoint
alter function resolver_validacion(text) owner to definidor
--> statement-breakpoint
revoke all on function resolver_validacion(text) from public
--> statement-breakpoint
grant execute on function resolver_validacion(text) to app
--> statement-breakpoint
create function validar_transicion_consulta() returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    if new.estado <> 'nueva' then
      raise exception 'transicion_invalida: una consulta empieza en estado nueva, no en %', new.estado;
    end if;
    return new;
  end if;
  if new.estado is distinct from old.estado then
    if not exists (
      select 1 from public.consulta_transiciones_validas v
      where v.desde = old.estado and v.hasta = new.estado
    ) then
      raise exception 'transicion_invalida: % -> %', old.estado, new.estado;
    end if;
    new.estado_desde := now();
  end if;
  return new;
end $$
--> statement-breakpoint
create trigger consultas_validar_transicion before insert or update on consultas for each row execute function validar_transicion_consulta()
