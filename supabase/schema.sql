-- =====================================================================
-- Brasa & Brioche — estrutura do banco de dados (Supabase / Postgres)
-- Cole este arquivo inteiro em: Supabase > SQL Editor > New query > Run
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) PERFIS: o "mini cadastro" do cliente.
--    O login (e-mail/senha) fica na tabela interna auth.users do Supabase;
--    aqui guardamos os dados extras ligados a ele pelo mesmo id.
-- ---------------------------------------------------------------------
create table public.perfis (
  id        uuid primary key references auth.users (id) on delete cascade,
  nome      text not null,
  telefone  text not null,
  email     text not null,
  is_admin  boolean not null default false,
  criado_em timestamptz not null default now(),
  constraint nome_tamanho check (char_length(nome) between 3 and 100),
  constraint telefone_valido check (
    telefone ~ '^[0-9()+ -]{10,20}$'
    and char_length(regexp_replace(telefone, '[^0-9]', '', 'g')) between 10 and 13
  )
);

-- Gatilho: sempre que alguém cria uma conta, cria o perfil automaticamente
-- usando o nome e o telefone enviados no cadastro.
create function public.criar_perfil()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.perfis (id, nome, telefone, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'nome', ''),
    coalesce(new.raw_user_meta_data ->> 'telefone', ''),
    new.email
  );
  return new;
end;
$$;

create trigger ao_criar_usuario
  after insert on auth.users
  for each row execute function public.criar_perfil();

-- Função auxiliar: o usuário logado é admin?
-- (security definer = roda com permissão do dono, sem cair nas regras RLS)
create function public.eh_admin()
returns boolean
language sql
stable
security definer set search_path = ''
as $$
  select coalesce((select is_admin from public.perfis where id = auth.uid()), false);
$$;

-- ---------------------------------------------------------------------
-- 2) PRODUTOS: o cardápio.
-- ---------------------------------------------------------------------
create table public.produtos (
  id        bigint generated always as identity primary key,
  categoria text not null check (categoria in ('frango', 'carne', 'vegetariano', 'vegano')),
  nome      text not null,
  descricao text not null,
  preco     numeric(6, 2) not null,
  imagem    text not null,
  ordem     int not null default 0
);

-- ---------------------------------------------------------------------
-- 3) RESERVAS
-- ---------------------------------------------------------------------
create table public.reservas (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references public.perfis (id) on delete cascade,
  data        date not null,
  horario     time not null,
  pessoas     int not null check (pessoas between 1 and 12),
  observacoes text,
  status      text not null default 'pendente' check (status in ('pendente', 'confirmada', 'cancelada')),
  criado_em   timestamptz not null default now(),
  -- fechado às segundas (isodow 1 = segunda-feira)
  constraint fechado_segunda check (extract(isodow from data) <> 1),
  -- reservas entre 18h00 e 22h30
  constraint horario_funcionamento check (horario between '18:00' and '22:30'),
  constraint observacoes_tamanho check (char_length(observacoes) <= 300)
);

-- No máximo 3 reservas futuras ativas por cliente (evita "inundar" o painel).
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

-- =====================================================================
-- SEGURANÇA (Row Level Security)
-- Com RLS ligado, NADA é permitido, a não ser o que as políticas abaixo
-- liberarem. É isso que protege os dados mesmo com a chave pública no site.
-- =====================================================================
alter table public.perfis   enable row level security;
alter table public.produtos enable row level security;
alter table public.reservas enable row level security;

-- Cardápio: qualquer visitante pode ler.
create policy "cardapio publico" on public.produtos
  for select to anon, authenticated using (true);

-- Perfis: cada um lê o seu; o admin lê todos.
create policy "ver proprio perfil" on public.perfis
  for select to authenticated using (id = auth.uid() or public.eh_admin());

-- Reservas: cada um vê as suas; o admin vê todas.
create policy "ver reservas" on public.reservas
  for select to authenticated using (user_id = auth.uid() or public.eh_admin());

-- Criar reserva: só para si mesmo, a partir de hoje (horário de Brasília), sempre como 'pendente'.
create policy "criar reserva" on public.reservas
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and status = 'pendente'
    and data >= (now() at time zone 'America/Sao_Paulo')::date
  );

-- Alterar reserva: o cliente só pode CANCELAR a própria; o admin pode mudar qualquer status.
create policy "alterar reserva" on public.reservas
  for update to authenticated
  using (user_id = auth.uid() or public.eh_admin())
  with check (public.eh_admin() or status = 'cancelada');

-- =====================================================================
-- PERMISSÕES DA API
-- Liberamos só o mínimo que o site usa (funciona mesmo com a opção
-- "Grant API access to new tables automatically" desligada).
-- anon = visitante sem login; authenticated = usuário logado.
-- =====================================================================
revoke all on public.perfis, public.produtos, public.reservas from anon, authenticated;

grant select on public.produtos to anon, authenticated;        -- ver o cardápio
grant select on public.perfis to authenticated;                -- ler o próprio perfil (admin: todos)
grant select, insert on public.reservas to authenticated;      -- ver e criar reservas
grant update (status) on public.reservas to authenticated;     -- só a coluna "status" pode mudar
revoke execute on function public.eh_admin() from public, anon;
grant execute on function public.eh_admin() to authenticated;

-- =====================================================================
-- CARDÁPIO INICIAL (12 itens, 3 por categoria)
-- =====================================================================
insert into public.produtos (categoria, nome, descricao, preco, imagem, ordem) values
  ('frango', 'Crispy Caipira',
   'Frango empanado na farinha panko, coleslaw da casa, picles e maionese de alho.',
   36.90, 'https://images.unsplash.com/photo-1606755962773-d324e0a13086', 1),
  ('frango', 'Chicken Brasa Picante',
   'Sobrecoxa empanada crocante, molho buffalo, cheddar e cebola roxa.',
   38.90, 'https://images.unsplash.com/photo-1637710847214-f91d99669e18', 2),
  ('frango', 'Torre de Frango',
   'Dois filés crocantes, queijo prato, alface americana e molho barbecue.',
   42.90, 'https://images.unsplash.com/photo-1615297928064-24977384d0da', 3),

  ('carne', 'Clássico Brasa',
   'Blend bovino de 180 g, queijo prato, alface, tomate, cebola e molho da casa.',
   34.90, 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd', 1),
  ('carne', 'Duplo Defumado',
   'Dois smash de 100 g, bacon artesanal, cheddar duplo e cebola caramelizada.',
   44.90, 'https://images.unsplash.com/photo-1553979459-d2229ba7433b', 2),
  ('carne', 'Brioche Supremo',
   'Blend angus de 200 g, cheddar inglês, picles e maionese de chipotle no pão brioche.',
   46.90, 'https://images.unsplash.com/photo-1607013251379-e6eecfffe234', 3),

  ('vegetariano', 'Verde Brasa',
   'Hambúrguer de grão-de-bico, guacamole, tomate e queijo coalho grelhado.',
   34.90, 'https://images.unsplash.com/photo-1520072959219-c595dc870360', 1),
  ('vegetariano', 'Caprese Grelhado',
   'Burger de cogumelos, mussarela de búfala, tomate, rúcula e pesto de manjericão.',
   36.90, 'https://images.unsplash.com/photo-1525059696034-4967a8e1dca2', 2),
  ('vegetariano', 'Horta Crocante',
   'Burger de lentilha, queijo prato, picles, alface e maionese verde.',
   33.90, 'https://images.unsplash.com/photo-1512152272829-e3139592d56f', 3),

  ('vegano', 'Falafel Burger',
   'Falafel crocante, homus, tahine, alface e cebola roxa. 100% vegetal.',
   35.90, 'https://images.unsplash.com/photo-1525164286253-04e68b9d94c6', 1),
  ('vegano', 'Planta Smash',
   'Burger de proteína vegetal, cheddar vegano, cebola grelhada e maionese de aquafaba.',
   39.90, 'https://images.unsplash.com/photo-1596662951482-0c4ba74a6df6', 2),
  ('vegano', 'Rústico da Horta',
   'Burger de feijão-preto e beterraba, abacate, rúcula e molho de mostarda.',
   34.90, 'https://images.unsplash.com/photo-1513185158878-8d8c2a2a3da3', 3);
