import { useEffect, useState } from "react";
import { Loader2, Package, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useCart } from "@/lib/cart";
import { formatBRL, formatOrderNumber } from "@/lib/order";
import { normalizeWhatsapp } from "@/lib/phone";
import { loginOrRegisterCustomerFn } from "@/lib/customer-auth.functions";
import type { Product } from "@/data/catalog";
import { ProductReviewForm } from "./ProductReviewForm";

type OrderRow = { id: string; order_number: number; created_at: string; status: string; total: number; items: unknown };
type OrderItem = { id: string; name: string; price: number; quantity: number };

function validName(value: string) {
  return value.trim().split(/\s+/).filter(Boolean).length >= 2;
}

function maskWhatsapp(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  if (!digits) return "";
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 7) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Não foi possível entrar. Confira os dados e tente novamente.";
}

export function CustomerOrdersDialog({ open, onOpenChange, products }: { open: boolean; onOpenChange: (open: boolean) => void; products: Product[] }) {
  const { session } = useAuth();
  const { add, setOpen: openCart } = useCart();
  const [fullName, setFullName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);

  async function load(userId: string) {
    setLoading(true);
    const { data, error } = await supabase.from("orders").select("id, order_number, created_at, status, total, items").eq("user_id", userId).order("created_at", { ascending: false });
    setLoading(false);
    if (error) { toast.error("Não foi possível carregar seus pedidos."); return; }
    setOrders(data ?? []);
    setLoaded(true);
  }

  useEffect(() => {
    if (open && session?.user.id) void load(session.user.id);
  }, [open, session?.user.id]);

  useEffect(() => {
    if (!open) {
      setLoaded(false);
      setOrders([]);
      setFullName("");
      setWhatsapp("");
    }
  }, [open]);

  async function loginOrRegister() {
    if (!validName(fullName)) { toast.error("Informe Nome e Sobrenome."); return; }
    const normalized = normalizeWhatsapp(whatsapp);
    if (!normalized) { toast.error("Informe um WhatsApp válido com DDD."); return; }

    setLoading(true);
    try {
      const result = await loginOrRegisterCustomerFn({ data: { fullName: fullName.trim(), whatsapp } });
      const { error: sessionError } = await supabase.auth.setSession({
        access_token: result.session.access_token,
        refresh_token: result.session.refresh_token,
      });
      if (sessionError) throw sessionError;
      await load(result.user.id);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }

  function reorder(raw: unknown) {
    const items = Array.isArray(raw) ? raw as OrderItem[] : [];
    let added = 0;
    for (const item of items) {
      const product = products.find(p => p.id === item.id && p.status === "available");
      if (!product) continue;
      for (let i = 0; i < Math.min(item.quantity, 99); i++) if (add({ id: product.id, name: product.name, price: product.price, maxPerCustomer: product.maxPerCustomer })) added++;
    }
    if (added) { toast.success(`${added} unidade(s) adicionadas ao carrinho.`); onOpenChange(false); openCart(true); }
    else toast.error("Nenhum item desse pedido está disponível para compra novamente.");
  }

  const statusLabel: Record<string,string> = { received: "Recebido", in_progress: "Em atendimento", awaiting_pix: "Aguardando Pix", completed: "Concluído", cancelled: "Cancelado" };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Package className="size-5" /> Meus Pedidos</DialogTitle>
        </DialogHeader>

        {!session && !loaded && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Informe seu nome e WhatsApp para acessar seus pedidos.</p>
            <div>
              <Label htmlFor="orders-full-name">Nome e Sobrenome</Label>
              <Input id="orders-full-name" name="customer_full_name" autoComplete="name" value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Seu nome e sobrenome" maxLength={120} />
            </div>
            <div>
              <Label htmlFor="orders-whatsapp">Telefone (WhatsApp)</Label>
              <Input id="orders-whatsapp" type="tel" inputMode="tel" name="customer_whatsapp" autoComplete="tel" value={whatsapp} onChange={e => setWhatsapp(maskWhatsapp(e.target.value))} placeholder="(00) 00000-0000" maxLength={15} />
            </div>
            <Button className="w-full" onClick={() => void loginOrRegister()} disabled={loading}>
              {loading && <Loader2 className="animate-spin" />}
              Consultar meus pedidos
            </Button>
          </div>
        )}

        {loading && <div className="flex justify-center py-8"><Loader2 className="animate-spin" /></div>}

        {loaded && !loading && (
          <div className="space-y-3">
            {orders.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">Você ainda não possui pedidos.</p> : orders.map(order => (
              <article key={order.id} className="rounded-xl border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-bold">Pedido {formatOrderNumber(order.order_number)}</p>
                    <p className="text-xs text-muted-foreground">{new Date(order.created_at).toLocaleString("pt-BR")}</p>
                  </div>
                  <span className="rounded-full bg-muted px-3 py-1 text-xs font-bold">{statusLabel[order.status] ?? order.status}</span>
                </div>
                <p className="mt-2 font-display text-lg font-extrabold text-primary">{formatBRL(Number(order.total))}</p>
                <Button size="sm" variant="outline" className="mt-2" onClick={() => reorder(order.items)}><RotateCcw className="size-4" /> Pedir novamente</Button>
                {order.status === "completed" && Array.isArray(order.items) && (order.items as OrderItem[]).map(item => (
                  <div key={item.id} className="mt-3 border-t border-border pt-3">
                    <div className="flex items-center gap-2">
                      {products.find(product => product.id === item.id) && <img src={products.find(product => product.id === item.id)!.image} alt="" className="size-10 rounded-md bg-white object-contain p-1" />}
                      <p className="text-sm font-semibold">{item.name}</p>
                    </div>
                    <ProductReviewForm productId={item.id} productName={item.name} orderId={order.id} />
                  </div>
                ))}
              </article>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
