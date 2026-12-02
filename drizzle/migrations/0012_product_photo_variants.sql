-- Product photo options: keep the real product id while allowing one order line per option.
CREATE OR REPLACE FUNCTION public.prepare_new_order()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_product public.products;
  v_item jsonb;
  v_items jsonb := '[]'::jsonb;
  v_total numeric(10,2) := 0;
  v_total_quantity bigint := 0;
  v_minimum_quantity integer;
  v_id text;
  v_quantity integer;
  v_previous integer;
  v_current_product_quantity integer;
  v_variant integer;
  v_image text;
  v_line_key text;
  v_seen text[] := ARRAY[]::text[];
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(NEW.user_id::text));

  IF NEW.delivery_method NOT IN ('pickup', 'van') THEN
    RAISE EXCEPTION 'Escolha retirada na loja ou despacho via Van';
  END IF;

  IF NEW.delivery_method = 'pickup' THEN
    NEW.pickup_name := trim(COALESCE(NEW.pickup_name, ''));
    NEW.pickup_document := trim(COALESCE(NEW.pickup_document, ''));
    IF length(NEW.pickup_name) < 3 OR length(NEW.pickup_name) > 100
       OR length(NEW.pickup_document) < 3 OR length(NEW.pickup_document) > 30 THEN
      RAISE EXCEPTION 'Informe o nome completo e o CPF ou RG de quem vai retirar';
    END IF;
    NEW.delivery_city := NULL;
    NEW.van_contact := NULL;
  ELSE
    NEW.delivery_city := trim(COALESCE(NEW.delivery_city, ''));
    NEW.van_contact := trim(COALESCE(NEW.van_contact, ''));
    IF length(NEW.delivery_city) < 2 OR length(NEW.delivery_city) > 100
       OR length(NEW.van_contact) < 2 OR length(NEW.van_contact) > 120 THEN
      RAISE EXCEPTION 'Informe a cidade de destino e o contato da Van ou A combinar';
    END IF;
    NEW.pickup_name := NULL;
    NEW.pickup_document := NULL;
  END IF;

  IF jsonb_typeof(NEW.items) <> 'array' OR jsonb_array_length(NEW.items) = 0 THEN
    RAISE EXCEPTION 'O pedido precisa ter pelo menos um item';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(NEW.items)
  LOOP
    v_id := v_item ->> 'id';
    IF v_id IS NULL OR length(v_id) > 120 THEN
      RAISE EXCEPTION 'Lista de produtos invalida';
    END IF;

    v_variant := NULL;
    IF NULLIF(v_item ->> 'variantIndex', '') IS NOT NULL THEN
      BEGIN
        v_variant := (v_item ->> 'variantIndex')::integer;
      EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION 'Opcao de foto invalida';
      END;
      IF v_variant < 1 OR v_variant > 3 THEN
        RAISE EXCEPTION 'Opcao de foto invalida';
      END IF;
    END IF;
    v_line_key := v_id || ':' || COALESCE(v_variant, 0)::text;
    IF v_line_key = ANY(v_seen) THEN
      RAISE EXCEPTION 'Lista de produtos invalida';
    END IF;
    v_seen := array_append(v_seen, v_line_key);

    v_image := NULLIF(v_item ->> 'selectedImageUrl', '');
    IF v_image IS NOT NULL AND (length(v_image) > 2048 OR v_image !~* '^https?://') THEN
      RAISE EXCEPTION 'Imagem da opcao invalida';
    END IF;

    BEGIN
      v_quantity := (v_item ->> 'quantity')::integer;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Quantidade invalida';
    END;
    IF v_quantity < 1 OR v_quantity > 99 OR (v_item ->> 'quantity') !~ '^[0-9]+$' THEN
      RAISE EXCEPTION 'A quantidade deve ficar entre 1 e 99';
    END IF;

    SELECT * INTO v_product FROM public.products WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Produto nao encontrado: %', v_id; END IF;
    IF v_product.status <> 'available' THEN
      RAISE EXCEPTION 'O produto % esta esgotado', v_product.name;
    END IF;

    IF v_product.max_per_customer > 0 THEN
      SELECT COALESCE(SUM((old_item ->> 'quantity')::integer), 0)
      INTO v_previous
      FROM public.orders old_order
      CROSS JOIN LATERAL jsonb_array_elements(old_order.items) old_item
      WHERE old_order.user_id = NEW.user_id
        AND old_order.status <> 'cancelled'
        AND old_item ->> 'id' = v_id;

      SELECT COALESCE(SUM((current_item ->> 'quantity')::integer), 0)
      INTO v_current_product_quantity
      FROM jsonb_array_elements(v_items) current_item
      WHERE current_item ->> 'id' = v_id;

      IF v_previous + v_current_product_quantity + v_quantity > v_product.max_per_customer THEN
        RAISE EXCEPTION 'Limite maximo de % unidade(s) por cliente para o produto %, considerando pedidos anteriores', v_product.max_per_customer, v_product.name;
      END IF;
    END IF;

    v_items := v_items || jsonb_build_array(
      jsonb_strip_nulls(jsonb_build_object(
        'id', v_product.id,
        'name', v_product.name,
        'price', v_product.price,
        'quantity', v_quantity,
        'subtotal', round(v_product.price * v_quantity, 2),
        'variantIndex', v_variant,
        'selectedImageUrl', v_image
      ))
    );
    v_total := v_total + (v_product.price * v_quantity);
    v_total_quantity := v_total_quantity + v_quantity;
  END LOOP;

  NEW.total := round(v_total, 2);
  SELECT COALESCE(
    (SELECT limite_minimo_pedido FROM public.configuracoes_loja WHERE id = 1),
    7
  ) INTO v_minimum_quantity;
  IF v_total_quantity < v_minimum_quantity THEN
    RAISE EXCEPTION 'O pedido minimo para compras online e % unidade(s)', v_minimum_quantity;
  END IF;
  NEW.items := v_items;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_order_items(p_order_id uuid, p_items jsonb)
 RETURNS orders
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_order public.orders;
  v_product public.products;
  v_item jsonb;
  v_items jsonb := '[]'::jsonb;
  v_total numeric(10,2) := 0;
  v_id text;
  v_quantity integer;
  v_previous integer;
  v_current_product_quantity integer;
  v_variant integer;
  v_image text;
  v_line_key text;
  v_seen text[] := ARRAY[]::text[];
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.team_members
    WHERE user_id = auth.uid() AND active = true
      AND (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'vendedor'))
  ) THEN
    RAISE EXCEPTION 'Apenas a equipe ativa pode editar pedidos';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido nao encontrado'; END IF;
  IF v_order.status NOT IN ('received', 'in_progress', 'awaiting_pix') THEN
    RAISE EXCEPTION 'Pedidos finalizados nao podem ser editados';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext(v_order.user_id::text));
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'O pedido precisa ter pelo menos um item';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    v_id := v_item ->> 'id';
    IF v_id IS NULL OR length(v_id) > 120 THEN
      RAISE EXCEPTION 'Lista de produtos invalida';
    END IF;

    v_variant := NULL;
    IF NULLIF(v_item ->> 'variantIndex', '') IS NOT NULL THEN
      BEGIN
        v_variant := (v_item ->> 'variantIndex')::integer;
      EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION 'Opcao de foto invalida';
      END;
      IF v_variant < 1 OR v_variant > 3 THEN
        RAISE EXCEPTION 'Opcao de foto invalida';
      END IF;
    END IF;
    v_line_key := v_id || ':' || COALESCE(v_variant, 0)::text;
    IF v_line_key = ANY(v_seen) THEN
      RAISE EXCEPTION 'Lista de produtos invalida';
    END IF;
    v_seen := array_append(v_seen, v_line_key);

    v_image := NULLIF(v_item ->> 'selectedImageUrl', '');
    IF v_image IS NOT NULL AND (length(v_image) > 2048 OR v_image !~* '^https?://') THEN
      RAISE EXCEPTION 'Imagem da opcao invalida';
    END IF;

    BEGIN
      v_quantity := (v_item ->> 'quantity')::integer;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Quantidade invalida';
    END;
    IF v_quantity < 1 OR v_quantity > 99 OR (v_item ->> 'quantity') !~ '^[0-9]+$' THEN
      RAISE EXCEPTION 'A quantidade deve ficar entre 1 e 99';
    END IF;

    SELECT * INTO v_product FROM public.products WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Produto nao encontrado: %', v_id; END IF;
    IF v_product.status <> 'available' AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_order.items) old_item
      WHERE old_item ->> 'id' = v_id
    ) THEN
      RAISE EXCEPTION 'O produto % esta esgotado', v_product.name;
    END IF;

    IF v_product.max_per_customer > 0 THEN
      SELECT COALESCE(SUM((old_item ->> 'quantity')::integer), 0)
      INTO v_previous
      FROM public.orders old_order
      CROSS JOIN LATERAL jsonb_array_elements(old_order.items) old_item
      WHERE old_order.user_id = v_order.user_id
        AND old_order.id <> p_order_id
        AND old_order.status <> 'cancelled'
        AND old_item ->> 'id' = v_id;

      SELECT COALESCE(SUM((current_item ->> 'quantity')::integer), 0)
      INTO v_current_product_quantity
      FROM jsonb_array_elements(p_items) current_item
      WHERE current_item ->> 'id' = v_id;

      IF v_previous + v_current_product_quantity > v_product.max_per_customer THEN
        RAISE EXCEPTION 'Limite maximo de % unidade(s) por cliente para o produto %, considerando pedidos anteriores', v_product.max_per_customer, v_product.name;
      END IF;
    END IF;

    v_items := v_items || jsonb_build_array(
      jsonb_strip_nulls(jsonb_build_object(
        'id', v_product.id,
        'name', v_product.name,
        'price', v_product.price,
        'quantity', v_quantity,
        'variantIndex', v_variant,
        'selectedImageUrl', v_image
      ))
    );
    v_total := v_total + (v_product.price * v_quantity);
  END LOOP;

  PERFORM set_config('giga.order_mutation', 'items', true);
  UPDATE public.orders
  SET items = v_items,
      total = round(v_total, 2),
      payment_proof_amount = NULL,
      payment_proof_validated_at = NULL,
      payment_proof_validated_total = NULL
  WHERE id = p_order_id
  RETURNING * INTO v_order;
  RETURN v_order;
END;
$function$;
