import { useEffect, useState } from "react";
import { ClipboardList, LogOut, Search, ShoppingCart, User } from "lucide-react";
import { ShareMenu } from "./ShareMenu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuth } from "@/lib/auth";
import { useCart } from "@/lib/cart";
import { formatWhatsapp } from "@/lib/phone";
import { Logo } from "./Logo";
import { CheckoutAuthDialog } from "./CheckoutAuthDialog";
import { supabase } from "@/integrations/supabase/client";

export function CatalogHeader({ query, onQueryChange, onLogoClick }: { query: string; onQueryChange: (q: string) => void; onLogoClick: () => void }) {
  const { count, setOpen } = useCart();
  const { session, profile, signOut } = useAuth();
  const [authOpen, setAuthOpen] = useState(false);
  const [minItems, setMinItems] = useState(7);
  const shareProps = { title: "GIGA SHOPPING — Tudo por R$ 7,50", text: "Confira nosso catálogo digital com preço único de R$ 7,50!", url: typeof window !== "undefined" ? window.location.origin : "" };

  useEffect(() => {
    let active = true;
    async function loadMinimum() {
      const { data } = await supabase.from("configuracoes_loja").select("limite_minimo_pedido").eq("id", 1).maybeSingle();
      const value = Number(data?.limite_minimo_pedido ?? 7);
      if (active && Number.isInteger(value) && value >= 1) setMinItems(value);
    }
    void loadMinimum();
    const channel = supabase.channel("giga-header-minimum")
      .on("postgres_changes", { event: "*", schema: "public", table: "configuracoes_loja", filter: "id=eq.1" }, payload => {
        const value = Number((payload.new as { limite_minimo_pedido?: number })?.limite_minimo_pedido);
        if (Number.isInteger(value) && value >= 1) setMinItems(value);
      })
      .subscribe();
    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, []);

  const accountButton = session ? (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label="Minha conta" className="flex h-8 w-8 items-center justify-center rounded-full border border-ink-foreground/30 p-0 text-xs font-bold text-ink-foreground md:h-10 md:w-auto md:gap-1 md:rounded-full md:px-3">
          <User className="size-4" />
          <span className="hidden md:inline">{profile?.full_name ? `Olá, ${profile.full_name.split(" ")[0]}` : "Minha conta"}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="font-normal">
          <p className="truncate font-bold">{profile?.full_name ?? "Cliente"}</p>
          {profile?.whatsapp && <p className="text-xs text-muted-foreground">{formatWhatsapp(profile.whatsapp)}</p>}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => window.dispatchEvent(new CustomEvent("giga:open-customer-orders"))}><ClipboardList className="size-4" /> Meus Pedidos</DropdownMenuItem>
        <DropdownMenuItem onClick={() => void signOut()}><LogOut className="size-4" /> Sair</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ) : (
    <button type="button" onClick={() => setAuthOpen(true)} aria-label="Entrar ou Cadastro" className="flex h-8 w-8 items-center justify-center rounded-full border border-ink-foreground/30 p-0 text-xs font-bold text-ink-foreground md:h-10 md:w-auto md:gap-1 md:rounded-full md:px-3">
      <User className="size-4" />
      <span className="hidden md:inline">Entrar / Cadastro</span>
    </button>
  );
  return (
    <header className="relative z-50 border-b border-[#D4AF37]/30 bg-[#111827] text-white">
      <div className="mx-auto flex max-w-6xl flex-col px-0 pt-2 md:grid md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-center md:gap-4 md:px-5 md:py-2">
        <div className="flex w-full items-center justify-between gap-1.5 px-2.5 md:contents">
          <button type="button" onClick={onLogoClick} aria-label="Voltar ao início da GIGA SHOPPING" className="w-[76px] shrink-0 cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:w-36 md:w-36"><Logo eager className="w-full" /></button>
          <div className="relative flex-1 min-w-0 max-w-[235px] mx-1 flex flex-col items-stretch select-none md:hidden">
            <svg aria-hidden="true" viewBox="0 0 22 18" className="absolute -top-1.5 -right-1.5 z-10 h-[18px] w-[22px] text-red-600">
              <path d="M4 13L8 5M10 15L14 3M16 15L19 8" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
            <div className="relative flex items-center gap-1 rounded-full bg-white border-[2px] border-red-600 ring-1 ring-red-600 shadow-sm pl-1.5 pr-1 py-0.5">
              <ShoppingCart aria-hidden="true" className="text-red-600 w-3.5 h-3.5 shrink-0 stroke-[2.5]" />
              <div className="flex-1 min-w-0 flex flex-col items-center justify-center">
                <span className="text-[#111] font-black text-[6.5px] min-[390px]:text-[7.5px] leading-none tracking-tight whitespace-nowrap">PEDIDO MÍNIMO ON-LINE</span>
                <span className="w-full rounded-full bg-gradient-to-b from-red-500 to-red-700 px-1.5 py-[2px] mt-[1.5px] text-center shadow-inner text-white font-black text-[8px] min-[390px]:text-[9px] leading-none whitespace-nowrap">{minItems} ITENS</span>
              </div>
            </div>
            <div className="-mt-[1px] mx-1.5 flex items-center justify-center gap-1 rounded-full bg-[#0b0b0b] border-[1.8px] border-red-600 px-2 py-[2.5px] shadow-sm">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="w-2.5 h-2.5 text-white shrink-0" fill="none">
                <path d="M8.1 3.2 3.2 8.1a5.5 5.5 0 0 0 0 7.8l4.9 4.9 4.9-4.9a5.5 5.5 0 0 0 0-7.8L8.1 3.2Z" fill="currentColor" />
                <path d="m15.9 3.2 4.9 4.9a5.5 5.5 0 0 1 0 7.8l-4.9 4.9-4.9-4.9a5.5 5.5 0 0 1 0-7.8l4.9-4.9Z" fill="currentColor" />
                <path d="m12 7.1 4.9 4.9-4.9 4.9-4.9-4.9L12 7.1Z" fill="#0b0b0b" />
              </svg>
              <span className="text-white font-extrabold text-[6.8px] min-[390px]:text-[7.8px] leading-none tracking-tight whitespace-nowrap">PAGAMENTO ON-LINE VIA PIX</span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 md:hidden">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center [&_button]:!h-8 [&_button]:!w-8 [&_button]:!justify-center [&_button]:!gap-0 [&_button]:!p-0 [&_button_span]:hidden"><ShareMenu {...shareProps} label="Compartilhar" /></div>
            {accountButton}
            <button type="button" onClick={() => setOpen(true)} aria-label={`Abrir carrinho, ${count} ${count === 1 ? "item" : "itens"}`} className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <ShoppingCart className="size-4" />
              {count > 0 && <span className="absolute -right-1 -top-1 z-10 flex h-4 min-w-4 items-center justify-center rounded-full bg-highlight px-1 text-[9px] font-extrabold text-highlight-foreground ring-2 ring-[#111827]">{count}</span>}
            </button>
          </div>
        </div>
        <label className="relative block w-full px-3 pb-2.5 pt-2 md:w-auto md:px-0 md:pb-0 md:pt-0">
          <span className="sr-only">Buscar produtos</span>
          <Search className="pointer-events-none absolute left-6 top-1/2 size-4 -translate-y-1/2 text-muted-foreground md:left-3" />
          <input type="search" value={query} onChange={(e) => onQueryChange(e.target.value)} placeholder="Buscar produtos..." className="h-10 w-full rounded-full border border-input bg-card pl-9 pr-3 text-base text-card-foreground outline-none placeholder:text-muted-foreground focus:border-primary sm:text-sm md:h-11" />
        </label>
        <div className="hidden shrink-0 items-center gap-1 md:flex">
          <ShareMenu {...shareProps} label="Compartilhar" />
          {accountButton}
          <button type="button" onClick={() => setOpen(true)} aria-label={`Abrir carrinho, ${count} ${count === 1 ? "item" : "itens"}`} className="relative flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground"><ShoppingCart className="size-5" />{count > 0 && <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-highlight px-1 text-[11px] font-extrabold text-highlight-foreground ring-2 ring-ink">{count}</span>}</button>
        </div>
      </div>
      <CheckoutAuthDialog open={authOpen} onOpenChange={setAuthOpen} identity={null} authOnly onComplete={() => {}} />
    </header>
  );
}
