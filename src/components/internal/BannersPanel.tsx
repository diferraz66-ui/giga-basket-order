import { useCallback, useEffect, useState, type ChangeEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ImagePlus, Loader2, Power, Trash2, Plus, ArrowUp, ArrowDown, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { listAllTopBanners, uploadTopBanner, setTopBannerActive, deleteTopBanner } from "@/lib/banners.functions";

type Banner = { name: string; active: boolean; url: string };

async function optimizeBanner(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / bitmap.width, 400 / bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas indisponível");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("Falha ao converter banner")), "image/webp", 0.82));
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export function BannersPanel() {
  const [banners, setBanners] = useState<Banner[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const listFn = useServerFn(listAllTopBanners);
  const uploadFn = useServerFn(uploadTopBanner);
  const toggleFn = useServerFn(setTopBannerActive);
  const deleteFn = useServerFn(deleteTopBanner);
  const reload = useCallback(async () => {
    try { setBanners(await listFn()); } catch { toast.error("Não foi possível carregar os banners."); }
    finally { setLoading(false); }
  }, [listFn]);
  useEffect(() => { void reload(); }, [reload]);
  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 12 * 1024 * 1024) { toast.error("Escolha uma imagem de até 12 MB."); return; }
    setBusy(true);
    try {
      const base64 = await optimizeBanner(file);
      await uploadFn({ data: { base64, contentType: "image/webp" } });
      toast.success("Banner enviado e ativado.");
      await reload();
    } catch { toast.error("Não foi possível enviar o banner."); }
    finally { setBusy(false); }
  }
  async function toggle(banner: Banner) {
    setBusy(true);
    try { await toggleFn({ data: { name: banner.name, active: !banner.active } }); await reload(); }
    catch { toast.error("Não foi possível alterar o banner."); }
    finally { setBusy(false); }
  }
  async function remove(banner: Banner) {
    if (!window.confirm("Excluir este banner permanentemente?")) return;
    setBusy(true);
    try { await deleteFn({ data: { name: banner.name } }); toast.success("Banner excluído."); await reload(); }
    catch { toast.error("Não foi possível excluir o banner."); }
    finally { setBusy(false); }
  }
  if (loading) return <div className="flex justify-center py-16"><Loader2 className="animate-spin" /></div>;
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-bold">Banners do topo</h3><p className="text-xs text-muted-foreground">Imagens convertidas no navegador para WebP, até 1200 × 400 px, qualidade 82%.</p></div><label className="inline-flex cursor-pointer"><input type="file" accept="image/*" className="sr-only" onChange={event=>void upload(event)} disabled={busy} /><span className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-bold text-primary-foreground"><ImagePlus className="size-4" /> Adicionar banner</span></label></div>
    {busy && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Salvando alteração...</p>}
    {banners.length===0 ? <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Nenhum banner cadastrado.</p> : <div className="grid gap-3 sm:grid-cols-2">{banners.map(banner=><article key={banner.name} className="overflow-hidden rounded-xl border border-border"><img src={banner.url} alt="Banner da vitrine" className="aspect-[3/1] w-full bg-white object-contain" loading="lazy" /><div className="flex items-center justify-between gap-2 p-3"><span className={banner.active ? "text-xs font-bold text-green-700" : "text-xs font-bold text-muted-foreground"}>{banner.active ? "Ativo na vitrine" : "Desativado"}</span><div className="flex gap-1"><Button size="sm" variant="outline" disabled={busy} onClick={()=>void toggle(banner)}><Power className="size-4" /> {banner.active ? "Desativar" : "Ativar"}</Button><Button size="icon" variant="ghost" className="text-destructive" aria-label="Excluir banner" disabled={busy} onClick={()=>void remove(banner)}><Trash2 /></Button></div></div></article>)}</div>}
    <StoreInfoCardsManager />
  </section>;
}

type InfoAction = "map" | "top100" | "pix_modal" | "delivery_modal" | "external_url";
type InfoCard = { id: string; sort_order: number; icon_name: string; title: string; description: string; button_label: string; action_type: InfoAction; action_target: string | null; active: boolean };
const DEFAULT_INFO_CARDS: Omit<InfoCard, "id">[] = [
  { sort_order: 1, icon_name: "MapPin", title: "Localização da Loja", description: "Rua Sete de Setembro, 141, Centro, Santo Antônio de Jesus - BA", button_label: "Ver no mapa", action_type: "map", action_target: "https://www.google.com/maps/search/?api=1&query=Rua+Sete+de+Setembro+141+Centro+Santo+Antonio+de+Jesus+BA", active: true },
  { sort_order: 2, icon_name: "Trophy", title: "Os 100 Mais Vendidos", description: "Ranking por vendas concluídas e seleção da equipe GIGA.", button_label: "Ver lista", action_type: "top100", action_target: null, active: true },
  { sort_order: 3, icon_name: "CreditCard", title: "Pagamento via Pix", description: "Pagamento exclusivo via Pix. Pedido mínimo de 7 itens ou R$ 52,50.", button_label: "Saiba mais", action_type: "pix_modal", action_target: null, active: true },
  { sort_order: 4, icon_name: "Truck", title: "Retirada ou Van Regional", description: "Retirada rápida no Centro de SAJ ou despacho pelas vans da região.", button_label: "Como funciona", action_type: "delivery_modal", action_target: null, active: true },
];
const ACTION_OPTIONS: { value: InfoAction; label: string }[] = [
  { value: "map", label: "Abrir Mapa" }, { value: "top100", label: "Abrir Os 100 Mais Vendidos" },
  { value: "pix_modal", label: "Abrir Modal Pix" }, { value: "delivery_modal", label: "Abrir Modal Retirada/Van" },
  { value: "external_url", label: "Abrir Link/WhatsApp personalizado" },
];
const ICON_OPTIONS = ["MapPin", "Trophy", "CreditCard", "Truck", "Info", "Star", "Phone"];

function StoreInfoCardsManager() {
  const [cards, setCards] = useState<InfoCard[]>([]);
  const [loadingCards, setLoadingCards] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const db = supabase as any;

  const reloadCards = useCallback(async () => {
    setLoadingCards(true);
    try {
      const { data, error } = await db.from("store_info_cards").select("*").order("sort_order", { ascending: true });
      if (error) throw error;
      setCards((data ?? []) as InfoCard[]);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
      toast.error("Não foi possível carregar os cards informativos.");
    } finally {
      setLoadingCards(false);
    }
  }, []);

  useEffect(() => { void reloadCards(); }, [reloadCards]);

  async function initialize() {
    if (saving || loadFailed || cards.length > 0) return;
    setSaving(true);
    try {
      const { data: existing, error: checkError } = await db.from("store_info_cards").select("id").limit(1);
      if (checkError) throw checkError;
      if (existing?.length) {
        toast.error("Já existem cards cadastrados. Atualize a lista.");
        await reloadCards();
        return;
      }
      const rows = DEFAULT_INFO_CARDS.map(card => ({ ...card, id: crypto.randomUUID() }));
      const { error } = await db.from("store_info_cards").insert(rows);
      if (error) throw error;
      toast.success("Os 4 cards padrão foram cadastrados.");
      await reloadCards();
    } catch {
      toast.error("Não foi possível inicializar os cards padrão.");
    } finally {
      setSaving(false);
    }
  }

  async function addCard() {
    if (saving || loadFailed) return;
    setSaving(true);
    try {
      const row = {
        id: crypto.randomUUID(),
        sort_order: cards.reduce((max, card) => Math.max(max, card.sort_order), 0) + 1,
        icon_name: "Info",
        title: "Novo card",
        description: "Descrição do card",
        button_label: "Saiba mais",
        action_type: "external_url",
        action_target: "",
        active: true,
      };
      const { error } = await db.from("store_info_cards").insert(row);
      if (error) throw error;
      toast.success("Novo card criado.");
      await reloadCards();
    } catch {
      toast.error("Não foi possível criar o card.");
    } finally {
      setSaving(false);
    }
  }

  function edit(id: string, patch: Partial<InfoCard>) {
    setCards(current => current.map(card => card.id === id ? { ...card, ...patch } : card));
  }

  async function save(card: InfoCard) {
    setSaving(true);
    try {
      const { error } = await db.from("store_info_cards").update({
        sort_order: card.sort_order,
        icon_name: card.icon_name,
        title: card.title,
        description: card.description,
        button_label: card.button_label,
        action_type: card.action_type,
        action_target: card.action_target,
      }).eq("id", card.id);
      if (error) throw error;
      toast.success("Card atualizado.");
    } catch {
      toast.error("Não foi possível salvar este card.");
    } finally {
      setSaving(false);
    }
  }

  async function toggle(card: InfoCard, active: boolean) {
    edit(card.id, { active });
    const { error } = await db.from("store_info_cards").update({ active }).eq("id", card.id);
    if (error) {
      edit(card.id, { active: card.active });
      toast.error("Não foi possível alterar a exibição.");
    }
  }

  async function move(index: number, direction: -1 | 1) {
    if (saving) return;
    const next = [...cards];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    const reordered = next.map((card, position) => ({ ...card, sort_order: position + 1 }));

    setSaving(true);
    setCards(reordered);
    try {
      // Use valores temporários negativos para não colidir com sort_order UNIQUE durante a troca.
      for (let position = 0; position < reordered.length; position += 1) {
        const { error } = await db.from("store_info_cards")
          .update({ sort_order: -(position + 1) })
          .eq("id", reordered[position].id);
        if (error) throw error;
      }
      for (const card of reordered) {
        const { error } = await db.from("store_info_cards")
          .update({ sort_order: card.sort_order })
          .eq("id", card.id);
        if (error) throw error;
      }
    } catch {
      toast.error("Não foi possível alterar a ordem.");
      await reloadCards();
    } finally {
      setSaving(false);
    }
  }

  async function remove(card: InfoCard) {
    if (saving || !window.confirm(`Excluir o card "${card.title}"?`)) return;
    setSaving(true);
    try {
      const { error } = await db.from("store_info_cards").delete().eq("id", card.id);
      if (error) throw error;
      toast.success("Card excluído.");
      await reloadCards();
    } catch {
      toast.error("Não foi possível excluir o card.");
    } finally {
      setSaving(false);
    }
  }

  return <section className="space-y-4 border-t border-border pt-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="font-bold">Cards Informativos da Vitrine</h3>
        <p className="text-xs text-muted-foreground">Edite os atalhos exibidos na faixa vermelha da vitrine pública.</p>
      </div>
      <div className="flex gap-2">
        {cards.length === 0 && !loadFailed && !loadingCards && (
          <Button type="button" variant="outline" disabled={saving} onClick={() => void initialize()}>
            <Plus className="size-4" /> Inicializar os 4 Cards Padrão
          </Button>
        )}
        <Button type="button" variant="cta" disabled={saving || loadingCards || loadFailed} onClick={() => void addCard()}>
          <Plus className="size-4" /> Novo Card
        </Button>
      </div>
    </div>
    {loadingCards ? (
      <div className="flex justify-center py-8"><Loader2 className="animate-spin" /></div>
    ) : loadFailed ? (
      <div className="space-y-3 rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
        <p>Não foi possível consultar os cards. Nenhuma alteração foi feita.</p>
        <Button type="button" variant="outline" disabled={saving} onClick={() => void reloadCards()}>Tentar novamente</Button>
      </div>
    ) : cards.length === 0 ? (
      <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
        A tabela ainda está vazia. Inicialize os quatro cards atuais ou crie um novo card pelo botão acima.
      </p>
    ) : (
      <div className="space-y-4">
        {cards.map((card, index) => (
          <article key={card.id} className="space-y-3 rounded-xl border border-border p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold">Card {index + 1}</span>
                <span className="text-xs text-muted-foreground">Ordem {card.sort_order}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">{card.active ? "Visível" : "Oculto"}</span>
                <Switch checked={card.active} disabled={saving} onCheckedChange={value => void toggle(card, value)} aria-label={card.active ? "Ocultar card" : "Ativar card"} />
                <Button type="button" size="icon" variant="outline" disabled={index === 0 || saving} aria-label="Mover card para cima" onClick={() => void move(index, -1)}><ArrowUp className="size-4" /></Button>
                <Button type="button" size="icon" variant="outline" disabled={index === cards.length - 1 || saving} aria-label="Mover card para baixo" onClick={() => void move(index, 1)}><ArrowDown className="size-4" /></Button>
                <Button type="button" size="icon" variant="ghost" className="text-destructive" disabled={saving} aria-label="Excluir card" onClick={() => void remove(card)}><Trash2 className="size-4" /></Button>
              </div>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="space-y-1 text-xs font-semibold">Título<Input value={card.title} disabled={saving} onChange={e => edit(card.id, { title: e.target.value })} /></label>
              <label className="space-y-1 text-xs font-semibold">Texto do Botão<Input value={card.button_label} disabled={saving} onChange={e => edit(card.id, { button_label: e.target.value })} /></label>
              <label className="space-y-1 text-xs font-semibold">Ícone
                <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={card.icon_name} disabled={saving} onChange={e => edit(card.id, { icon_name: e.target.value })}>
                  {ICON_OPTIONS.map(icon => <option key={icon} value={icon}>{icon}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-xs font-semibold">Ação ao clicar
                <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={card.action_type} disabled={saving} onChange={e => edit(card.id, { action_type: e.target.value as InfoAction, action_target: e.target.value === "external_url" || e.target.value === "map" ? card.action_target : null })}>
                  {ACTION_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-xs font-semibold md:col-span-2">Descrição
                <textarea className="min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={card.description} disabled={saving} onChange={e => edit(card.id, { description: e.target.value })} />
              </label>
              {(card.action_type === "external_url" || card.action_type === "map") && (
                <label className="space-y-1 text-xs font-semibold md:col-span-2">
                  {card.action_type === "map" ? "Link do mapa (opcional)" : "Link ou WhatsApp (URL completa)"}
                  <Input value={card.action_target ?? ""} disabled={saving} placeholder={card.action_type === "map" ? "Link do Google Maps" : "https://wa.me/..."} onChange={e => edit(card.id, { action_target: e.target.value })} />
                </label>
              )}
            </div>
            <div className="flex justify-end">
              <Button type="button" variant="cta" size="sm" disabled={saving} onClick={() => void save(card)}><Save className="size-4" /> Salvar card</Button>
            </div>
          </article>
        ))}
        <Button type="button" variant="outline" disabled={saving} onClick={() => void addCard()}><Plus className="size-4" /> Novo Card</Button>
      </div>
    )}
  </section>;
}
