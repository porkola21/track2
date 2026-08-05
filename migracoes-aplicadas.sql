-- ============================================================================
--  Track Ultimate — migrações do banco (Supabase)
--
--  IMPORTANTE: este arquivo é DOCUMENTAÇÃO. Tudo aqui JÁ FOI APLICADO no seu
--  projeto Supabase. Ele existe para você ter o histórico e para conseguir
--  recriar o banco do zero se algum dia precisar.
--
--  Rodar de novo não quebra nada: tudo aqui é CREATE OR REPLACE ou
--  ADD COLUMN IF NOT EXISTS.
--
--  O código do site (o .zip) e o banco são duas coisas separadas. Trocar a
--  versão do site na Vercel NÃO desfaz nada daqui, e aplicar isto aqui NÃO
--  depende de qual versão está no ar.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 15 · Shopify: token permanente virou Client ID + Chave secreta
--
-- A Shopify aposentou o token shpat_ que nunca expirava. Agora guardamos as
-- credenciais do app e trocamos por um token de 24h, renovado sozinho.
-- ----------------------------------------------------------------------------

alter table loja
  add column if not exists shopify_client_id     text,
  add column if not exists shopify_client_secret text,
  add column if not exists shopify_token_expira_em timestamptz;


-- ----------------------------------------------------------------------------
-- 16/17 · Vínculo loja ↔ conta de anúncio
--
-- Dois defeitos corrigidos:
--
--   (a) Data retroativa quebrava. A função encerrava o vínculo aberto em
--       (nova_data - 1) sem checar quando ele tinha começado. Se ele começava
--       DEPOIS dessa data, o intervalo saía invertido e o Postgres recusava com
--       "range lower bound must be less than or equal to range upper bound".
--
--   (b) Encerrava TODOS os vínculos abertos da loja, o que impedia a mesma
--       loja de rodar em duas contas ao mesmo tempo. Agora o encerramento é
--       limitado ao par (loja, conta).
-- ----------------------------------------------------------------------------

create or replace function public.trocar_conta(
  p_loja uuid, p_conta_nova uuid, p_padrao text, p_a_partir_de date
) returns uuid
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare v_id uuid;
begin
  if p_a_partir_de > current_date then
    raise exception 'a data de inicio nao pode estar no futuro';
  end if;

  -- vinculo desta loja NESTA conta que comecaria no mesmo dia ou depois:
  -- seria engolido pelo novo, entao some
  delete from vinculo_loja_conta
   where loja_id = p_loja
     and conta_id = p_conta_nova
     and valido_ate is null
     and valido_de >= p_a_partir_de;

  -- vinculo desta loja NESTA conta que comecou antes: encerra na vespera
  update vinculo_loja_conta
     set valido_ate = p_a_partir_de - 1
   where loja_id = p_loja
     and conta_id = p_conta_nova
     and valido_ate is null
     and valido_de < p_a_partir_de;

  insert into vinculo_loja_conta (loja_id, conta_id, padrao_nome, valido_de)
  values (p_loja, p_conta_nova, p_padrao, p_a_partir_de)
  returning id into v_id;

  return v_id;
end $function$;


-- Como trocar de conta deixou de ser automático, precisa existir o encerrar
-- manual — o botão "Encerrar" na lista de vínculos vigentes.
create or replace function public.encerrar_vinculo(p_id uuid, p_ate date)
returns void
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare v_de date;
begin
  select valido_de into v_de from vinculo_loja_conta where id = p_id;
  if v_de is null then
    raise exception 'vinculo nao encontrado';
  end if;
  if p_ate < v_de then
    raise exception 'a data de fim nao pode ser anterior ao inicio do vinculo';
  end if;
  update vinculo_loja_conta set valido_ate = p_ate where id = p_id;
end $function$;


-- ----------------------------------------------------------------------------
-- 18 · Custo de produto retroativo e recálculo do COGS
--
-- Dois defeitos corrigidos:
--
--   (a) Mesmo problema de data retroativa que trocar_conta tinha.
--
--   (b) O COGS era congelado no instante em que o pedido entrava. Quem
--       cadastrava o custo DEPOIS de importar o histórico ficava com
--       custo_unitario_aplicado = 0 para sempre, e o lucro saía inflado.
--
--       O certo é: o custo aplicado a um dia é o que vigorava NAQUELE DIA, e
--       isso continua verdadeiro mesmo se o cadastro vier depois.
--
--       Dia FECHADO nunca é tocado — continua congelado como estava, e a
--       divergência vai para log_ajuste.
-- ----------------------------------------------------------------------------

create or replace function public.recalcular_cogs(
  p_produto uuid default null, p_de date default null, p_ate date default null
) returns integer
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare n integer;
begin
  with alvo as (
    select f.dia, f.loja_id, f.produto_id,
           coalesce((
             select c.custo_unitario from custo_produto c
              where c.produto_id = f.produto_id
                and c.valido_de <= f.dia
                and (c.valido_ate is null or c.valido_ate >= f.dia)
              order by c.valido_de desc limit 1
           ), 0) as certo
      from fato_cogs_dia f
     where (p_produto is null or f.produto_id = p_produto)
       and (p_de is null or f.dia >= p_de)
       and (p_ate is null or f.dia <= p_ate)
       and not exists (select 1 from fechamento_dia d where d.dia = f.dia)
  )
  update fato_cogs_dia f
     set custo_unitario_aplicado = a.certo
    from alvo a
   where f.dia = a.dia and f.loja_id = a.loja_id and f.produto_id = a.produto_id
     and f.custo_unitario_aplicado is distinct from a.certo;

  get diagnostics n = row_count;
  return n;
end $function$;


create or replace function public.atualizar_custo(
  p_produto uuid, p_custo numeric, p_a_partir_de date
) returns uuid
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare v_id uuid;
begin
  delete from custo_produto
   where produto_id = p_produto
     and valido_ate is null
     and valido_de >= p_a_partir_de;

  update custo_produto
     set valido_ate = p_a_partir_de - 1
   where produto_id = p_produto
     and valido_ate is null
     and valido_de < p_a_partir_de;

  insert into custo_produto (produto_id, custo_unitario, valido_de)
  values (p_produto, p_custo, p_a_partir_de)
  returning id into v_id;

  -- reaplica nos dias abertos; dias fechados ficam intocados
  perform recalcular_cogs(p_produto, null, null);

  return v_id;
end $function$;


-- ----------------------------------------------------------------------------
-- Útil de vez em quando
-- ----------------------------------------------------------------------------

-- Reaplicar o custo em todos os dias abertos (depois de mexer numa vigência):
--   select recalcular_cogs();

-- Ver os vínculos e suas vigências:
--   select l.nome loja, ca.nome conta, v.padrao_nome, v.valido_de, v.valido_ate
--     from vinculo_loja_conta v
--     join loja l on l.id = v.loja_id
--     join conta_anuncio ca on ca.id = v.conta_id
--    order by v.valido_de;

-- Gasto que ainda não foi atribuído a nenhuma loja:
--   select g.dia, ca.nome conta, g.campanha_nome, g.gasto
--     from gasto_nao_atribuido g
--     join conta_anuncio ca on ca.id = g.conta_id
--    where g.resolvido_loja_id is null
--    order by g.gasto desc;
