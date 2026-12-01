DROP POLICY IF EXISTS "Anyone can subscribe push" ON public.push_subscriptions;
REVOKE INSERT ON public.push_subscriptions FROM anon, authenticated;

DROP POLICY IF EXISTS "Leitura publica das configuracoes da loja" ON public.configuracoes_loja;
CREATE POLICY "Leitura publica da configuracao unica da loja" ON public.configuracoes_loja
  FOR SELECT TO anon, authenticated USING (id = 1);