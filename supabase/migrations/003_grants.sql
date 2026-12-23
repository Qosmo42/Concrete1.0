-- Permissões das tabelas para usuários logados.
-- Projetos novos do Supabase não dão mais essas permissões automaticamente;
-- sem elas aparece "permission denied for table ...". O RLS ("socios")
-- continua liberando só os 3 e-mails dos sócios.
grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete
  on all tables in schema public to authenticated, service_role;

grant usage, select on all sequences in schema public to authenticated, service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated, service_role;

grant execute on function public.is_partner() to authenticated;
