import { useState, type FormEvent } from "react";
import { Loader2, Store, Truck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { loginOrRegisterCustomerFn } from "@/lib/customer-auth.functions";
import type { DeliveryDetails } from "@/lib/order";
import { Logo } from "./Logo";

export type CheckoutIdentity = { userId: string; fullName: string; whatsapp: string };
export type CheckoutResult = { identity: CheckoutIdentity; delivery: DeliveryDetails };

function validName(value: string) { return value.trim().split(/\\s+/).filter(Boolean).length >= 2; }
function maskWhatsapp(value: string) {
  const digits = value.replace(/\\D/g, "").slice(0, 11);
  if (!digits) return "";
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 7) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}
function getErrorMessage(error: unknown) { return error instanceof Error ? error.message : "Não foi possível concluir. Confira os dados e tente novamente."; }

export function CheckoutAuthDialog({ open, onOpenChange, identity, onComplete }: {
  open: boolean; onOpenChange: (open: boolean) => void; identity: CheckoutIdentity | null; onComplete: (result: CheckoutResult) => void;
}) {
  const [authenticatedIdentity, setAuthenticatedIdentity] = useState<CheckoutIdentity | null>(identity);
  const [fullName, setFullName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [acceptsOffers, setAcceptsOffers] = useState(false);
  const [deliveryMethod, setDeliveryMethod] = useState<"pickup" | "van" | "">("");
  const [pickupName, setPickupName] = useState("");
  const [pickupDocument, setPickupDocument] = useState("");
  const [deliveryCity, setDeliveryCity] = useState("");
  const [vanContact, setVanContact] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const currentIdentity = identity ?? authenticatedIdentity;

  function parseDelivery(): DeliveryDetails | null {
    if (!deliveryMethod) { setError("Escolha retirada na loja ou despacho via Van."); return null; }
    if (deliveryMethod === "pickup") {
      if (pickupName.trim().length < 3 || pickupDocument.trim().length < 3) { setError("Informe o nome completo e o CPF ou RG de quem vai retirar."); return null; }
      return { method: "pickup", pickupName: pickupName.trim(), pickupDocument: pickupDocument.trim() };
    }
    if (deliveryCity.trim().length < 2 || vanContact.trim().length < 2) { setError("Informe a cidade de destino e a Van ou escreva ‘A combinar’."); return null; }
    return { method: "van", deliveryCity: deliveryCity.trim(), vanContact: vanContact.trim() };
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return; setError(null);
    if (currentIdentity) { const delivery = parseDelivery(); if (delivery) onComplete({ identity: currentIdentity, delivery }); return; }
    if (!validName(fullName)) { setError("Informe Nome e Sobrenome."); return; }
    setBusy(true);
    try {
      const result = await loginOrRegisterCustomerFn({ data: { fullName: fullName.trim(), whatsapp } });
      const { error: sessionError } = await supabase.auth.setSession({ access_token: result.session.access_token, refresh_token: result.session.refresh_token });
      if (sessionError) throw sessionError;
      if (acceptsOffers) {
        const { error: optInError } = await supabase.from("profiles").update({ accepts_offers: true, marketing_opt_in: true, marketing_opt_in_at: new Date().toISOString() }).eq("id", result.user.id);
        if (optInError) console.warn("Opt-in de ofertas não foi registrado", optInError.message);
      }
      const userIdentity = { userId: result.user.id, fullName: result.user.full_name, whatsapp: result.user.whatsapp };
      setAuthenticatedIdentity(userIdentity);
      toast.success("Cadastro confirmado!");
    } catch (caught) { setError(getErrorMessage(caught)); }
    finally { setBusy(false); }
  }

  return <Dialog open={open} onOpenChange={value => { if (!busy) onOpenChange(value); }}>
    <DialogContent className="max-h-[94vh] overflow-y-auto p-5 sm:max-w-lg sm:p-6">
      <DialogHeader><Logo className="mb-2 w-40" /><DialogTitle className="font-display text-xl uppercase">{currentIdentity ? "Como você quer receber?" : "Cadastro para finalizar"}</DialogTitle><DialogDescription>{currentIdentity ? `${currentIdentity.fullName}, escolha a forma de recebimento do seu pedido.` : "Informe seu nome e WhatsApp para continuar. A forma de recebimento será solicitada na finalização."}</DialogDescription></DialogHeader>
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {!currentIdentity && <>
          <div className="space-y-1.5"><Label htmlFor="checkout-full-name">Nome e Sobrenome</Label><Input id="checkout-full-name" name="customer_full_name" autoComplete="name" value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Seu nome e sobrenome" maxLength={120} className="h-12 text-base" /></div>
          <div className="space-y-1.5"><Label htmlFor="checkout-whatsapp">Telefone (WhatsApp)</Label><Input id="checkout-whatsapp" type="tel" inputMode="tel" name="customer_whatsapp" autoComplete="tel" value={whatsapp} onChange={e => setWhatsapp(maskWhatsapp(e.target.value))} placeholder="(00) 00000-0000" maxLength={15} className="h-12 text-base" /></div>
          <label className="flex items-start gap-3 rounded-xl border border-border p-3 text-sm leading-snug"><Checkbox id="checkout-opt-in" checked={acceptsOffers} onCheckedChange={value => setAcceptsOffers(value === true)} className="mt-0.5" /><span>Quero receber novidades, promoções e ofertas da GIGA Shopping pelo WhatsApp.<span className="mt-1 block text-xs text-muted-foreground">Opcional.</span></span></label>
        </>}
        {currentIdentity && <>
          <fieldset className="space-y-3 border-t border-border pt-4"><legend className="px-1 text-sm font-bold">Forma de recebimento *</legend><RadioGroup value={deliveryMethod} onValueChange={value => { setDeliveryMethod(value as "pickup" | "van"); setError(null); }} className="gap-2">
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3 text-sm font-bold has-checked:border-primary has-checked:bg-accent"><RadioGroupItem value="pickup" id="delivery-pickup" className="mt-0.5"/><Store className="mt-0.5 size-5 shrink-0 text-primary"/><span>RETIRADA NA LOJA<span className="mt-0.5 block text-xs font-normal text-muted-foreground">Santo Antônio de Jesus - BA</span></span></label>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3 text-sm font-bold has-checked:border-primary has-checked:bg-accent"><RadioGroupItem value="van" id="delivery-van" className="mt-0.5"/><Truck className="mt-0.5 size-5 shrink-0 text-primary"/><span>DESPACHO VIA VAN / TRANSPORTE<span className="mt-0.5 block text-xs font-normal text-muted-foreground">Interior</span></span></label>
          </RadioGroup></fieldset>
          {deliveryMethod === "pickup" && <div className="space-y-3 rounded-xl bg-muted p-3"><div className="space-y-1.5"><Label htmlFor="pickup-name">Nome completo de quem vai retirar *</Label><Input id="pickup-name" value={pickupName} onChange={e => setPickupName(e.target.value)} maxLength={100} autoComplete="name"/></div><div className="space-y-1.5"><Label htmlFor="pickup-document">CPF ou RG de quem vai retirar *</Label><Input id="pickup-document" value={pickupDocument} onChange={e => setPickupDocument(e.target.value)} maxLength={30}/></div></div>}
          {deliveryMethod === "van" && <div className="space-y-3 rounded-xl bg-muted p-3"><p className="rounded-lg bg-accent px-3 py-2 text-sm font-bold text-accent-foreground">⚠️ Atenção: A despesa de retirada e transporte via Van é totalmente por conta do cliente.</p><div className="space-y-1.5"><Label htmlFor="delivery-city">Cidade / Localidade de destino *</Label><Input id="delivery-city" value={deliveryCity} onChange={e => setDeliveryCity(e.target.value)} maxLength={100}/></div><div className="space-y-1.5"><Label htmlFor="van-contact">Nome / Contato da Van ou Transportador *</Label><Input id="van-contact" value={vanContact} onChange={e => setVanContact(e.target.value)} placeholder="Se ainda não souber, escreva: A combinar" maxLength={120}/></div></div>}
        </>}
        {error && <p role="alert" className="rounded-lg bg-accent px-3 py-2 text-sm font-medium text-accent-foreground">{error}</p>}
        <Button type="submit" variant="cta" className="h-12 w-full text-base" disabled={busy}>{busy && <Loader2 className="animate-spin"/>}{currentIdentity ? "Confirmar e finalizar pedido" : "Continuar / Entrar"}</Button>
      </form>
      <p className="text-center text-xs text-muted-foreground">Usamos seus dados só para identificar e organizar seus pedidos, conforme a LGPD.</p>
    </DialogContent>
  </Dialog>;
}
