-- =====================================================================
-- Migração de segurança (rodar UMA vez no banco que já existe)
-- Supabase > SQL Editor > New query > colar este arquivo inteiro > Run
-- Instalações novas não precisam disto: o schema.sql já inclui tudo.
-- =====================================================================

-- 1) Limites de tamanho/formato (o maxlength do HTML pode ser burlado pela API).
alter table public.perfis
  add constraint nome_tamanho check (char_length(nome) between 3 and 100),
  add constraint telefone_valido check (
    telefone ~ '^[0-9()+ -]{10,20}$'
    and char_length(regexp_replace(telefone, '[^0-9]', '', 'g')) between 10 and 13
  );

alter table public.reservas
  add constraint observacoes_tamanho check (char_length(observacoes) <= 300);

-- 2) No máximo 3 reservas futuras ativas por cliente (evita "inundar" o painel).
create function public.limitar_reservas()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.reservas
      where user_id = new.user_id
        and status <> 'cancelada'
        and data >= (now() at time zone 'America/Sao_Paulo')::date) >= 3 then
    raise exception 'limite_reservas: no máximo 3 reservas ativas por cliente';
  end if;
  return new;
end;
$$;

create trigger antes_de_reservar
  before insert on public.reservas
  for each row execute function public.limitar_reservas();

-- 3) eh_admin() só para usuários logados (antes respondia "false" a qualquer visitante).
revoke execute on function public.eh_admin() from public, anon;
grant execute on function public.eh_admin() to authenticated;
