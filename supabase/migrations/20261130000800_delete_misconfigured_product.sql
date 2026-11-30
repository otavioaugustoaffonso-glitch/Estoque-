-- =============================================================================
-- 0800 · Exclusão de produto cadastrado por engano
-- =============================================================================
-- Um produto cujo único registro é o saldo inicial (lançado no cadastro) e que
-- nunca entrou em compras ou solicitações pode ser excluído por completo.
-- Com qualquer histórico real, continua sendo apenas arquivado.
-- A exclusão fica registrada na auditoria.
-- =============================================================================
create or replace function public.delete_or_archive_product(p_product uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
  v_name text;
  v_code text;
  v_only_initial boolean;
begin
  select company_id, name, internal_code into v_company, v_name, v_code from public.products where id = p_product;
  if v_company is null then raise exception 'Produto não encontrado.' using errcode = 'P0002'; end if;
  perform app.require_role(v_company, '{admin,manager}');

  select not exists (
           select 1 from public.stock_movements
            where product_id = p_product
              and not (type = 'manual_entry' and reason = 'Saldo inicial')
         )
     and (select count(*) from public.stock_movements where product_id = p_product) <= 1
    into v_only_initial;

  if not v_only_initial
     or exists (select 1 from public.purchase_order_items where product_id = p_product)
     or exists (select 1 from public.purchase_requests where product_id = p_product) then
    update public.products set active = false where id = p_product;
    return 'archived';
  end if;

  perform set_config('app.allow_movement_purge', 'on', true);
  delete from public.stock_movements where product_id = p_product;
  perform set_config('app.allow_movement_purge', 'off', true);
  delete from public.stock_levels where product_id = p_product;
  delete from public.products where id = p_product;
  perform app.log(v_company, 'rpc:delete_product', 'products', p_product::text,
                  jsonb_build_object('name', v_name, 'internal_code', v_code, 'motivo', 'cadastro com apenas saldo inicial'));
  return 'deleted';
end;
$$;
revoke all on function public.delete_or_archive_product(uuid) from public, anon;
grant execute on function public.delete_or_archive_product(uuid) to authenticated, service_role;
