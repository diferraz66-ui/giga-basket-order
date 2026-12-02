import { useState } from "react";
import { ClipboardList, LogOut, Search, ShoppingCart, User } from "lucide-react";
import { ShareMenu } from "./ShareMenu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuth } from "@/lib/auth";
import { useCart } from "@/lib/cart";
import { formatWhatsapp } from "@/lib/phone";
import { Logo } from "./Logo";
import { CheckoutAuthDialog } from "./CheckoutAuthDialog";

export function CatalogHeader({ query, onQueryChange, onLogoClick }: { query: string; onQueryChange: (q: string) => void; onLogoClick: () => void }) {
  const { count, setOpen } = useCart();
  const { session, profile, signOut } = useAuth();
  const [authOpen, setAuthOpen] = useState(false);
  const shareProps = { title: "GIGA SHOPPING — Tudo por R$ 7,50", text: "Confira nosso catálogo digital com preço único de R$ 7,50!", url: typeof window !== "undefined" ? window.location.origin : "" };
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
          <div className="min-w-0 flex-1 px-1 text-center md:hidden">
            <p className="flex flex-nowrap items-center justify-center gap-1 whitespace-nowrap text-[8px] font-extrabold uppercase leading-tight tracking-[-0.055em] sm:text-[10px] sm:tracking-[-0.035em]"><span>PEDIDO MÍNIMO ON-LINE:</span><span className="rounded-full bg-red-600 px-1.5 py-0.5 text-white">7 ITENS</span></p>
            <p className="flex flex-nowrap items-center justify-center gap-1 whitespace-nowrap text-[8px] font-extrabold uppercase leading-tight tracking-[-0.055em] sm:text-[10px] sm:tracking-[-0.035em]"><span>PAGAMENTO ON-LINE VIA</span><span className="rounded-full bg-red-600 px-1.5 py-0.5 text-white">PIX</span></p>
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
