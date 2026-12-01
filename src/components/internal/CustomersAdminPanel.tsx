import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Loader2, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog";
import { adminListCustomersFn, adminCreateCustomerFn, adminUpdateCustomerFn, adminDeleteCustomerFn, adminResetAllCustomersFn } from "@/lib/customer-auth.functions";
import { formatWhatsapp } from "@/lib/phone";

type Customer = { id: string; full_name: string; whatsapp: string; birth_date: string | null; created_at: string | null };
type Draft = { fullName: string; whatsapp: string; birthDate: string; password: string };
const emptyDraft: Draft = { fullName: "", whatsapp: "", birthDate: "", password: "" };

function validName(value: string) { return value.trim().split(/\s+/).filter(Boolean).length >= 2; }
function toDateInput(value: string | null) { if (!value) return ""; if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value; const parsed = new Date(value); return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString().slice(0, 10); }

export function CustomersAdminPanel() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Customer | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetText, setResetText] = useState("");
  const [resetting, setResetting] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    try { setCustomers(await adminListCustomersFn({ data: {} })); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível carregar os clientes."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const visible = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const digits = query.replace(/\D/g, "");
    if (!normalized) return customers;
    return customers.filter(c => c.full_name.toLowerCase().includes(normalized) || c.whatsapp.replace(/\D/g, "").includes(digits));
  }, [customers, query]);

  function openNew() { setEditing(null); setDraft(emptyDraft); setModalOpen(true); }
  function openEdit(customer: Customer) { setEditing(customer); setDraft({ fullName: customer.full_name, whatsapp: customer.whatsapp, birthDate: toDateInput(customer.birth_date), password: "" }); setModalOpen(true); }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!validName(draft.fullName)) { toast.error("Informe Nome e Sobrenome."); return; }
    if (!draft.whatsapp.trim() || !draft.birthDate || (!editing && draft.password.length < 6) || (draft.password && draft.password.length < 6)) {
      toast.error("Confira WhatsApp, data de nascimento e senha (mínimo de 6 caracteres)."); return;
    }
    setSaving(true);
    try {
      if (editing) await adminUpdateCustomerFn({ data: { customerId: editing.id, fullName: draft.fullName.trim(), whatsapp: draft.whatsapp, birthDate: draft.birthDate, ...(draft.password ? { password: draft.password } : {}) } });
      else await adminCreateCustomerFn({ data: { fullName: draft.fullName.trim(), whatsapp: draft.whatsapp, birthDate: draft.birthDate, password: draft.password } });
      toast.success(editing ? "Cadastro atualizado." : "Cliente cadastrado.");
      setModalOpen(false); await reload();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível salvar o cliente."); }
    finally { setSaving(false); }
  }

  async function remove() {
    if (!deleteTarget) return;
    setSaving(true);
    try { await adminDeleteCustomerFn({ data: { customerId: deleteTarget.id } }); toast.success("Cadastro excluído."); setDeleteTarget(null); await reload(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível excluir o cadastro."); }
    finally { setSaving(false); }
  }

  async function resetAll() {
    if (resetText !== "ZERAR CLIENTES") return;
    setResetting(true);
    try { const result = await adminResetAllCustomersFn({ data: { confirmation: "ZERAR CLIENTES" } }); toast.success(`${result.deleted} cadastro(s) removido(s).`); setResetOpen(false); setResetText(""); await reload(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível zerar os cadastros."); }
    finally { setResetting(false); }
  }

  return <section className="space-y-4">
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
      <div><p className="text-sm text-muted-foreground">Total de clientes cadastrados</p><p className="text-3xl font-extrabold">{loading ? "…" : customers.length}</p></div>
      <div className="flex flex-wrap gap-2"><Button variant="destructive" onClick={() => { setResetText(""); setResetOpen(true); }} disabled={loading || !customers.length}><Trash2 /> Zerar Todos os Cadastros</Button><Button variant="cta" onClick={openNew}><Plus /> Novo Cliente</Button></div>
    </div>
    <div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar por nome, sobrenome ou WhatsApp" /></div>
    {loading ? <div className="flex justify-center py-16"><Loader2 className="animate-spin" /></div> : <div className="overflow-hidden rounded-2xl border border-border bg-card">
      {visible.map(customer => <article key={customer.id} className="flex flex-col gap-3 border-b border-border p-4 last:border-0 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0"><p className="font-bold">{customer.full_name}</p><p className="text-sm text-muted-foreground">{formatWhatsapp(customer.whatsapp)}</p><p className="text-xs text-muted-foreground">Nascimento: {customer.birth_date ? toDateInput(customer.birth_date).split("-").reverse().join("/") : "Não informado"}</p></div>
        <div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={() => openEdit(customer)}><Pencil /> Alterar Dados / Nova Senha</Button><Button variant="destructive" size="sm" onClick={() => setDeleteTarget(customer)}><Trash2 /> Excluir Cadastro</Button></div>
      </article>)}
      {visible.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">Nenhum cliente encontrado.</p>}
    </div>}
    <Dialog open={modalOpen} onOpenChange={setModalOpen}><DialogContent className="max-h-[95vh] overflow-y-auto sm:max-w-lg"><DialogHeader><DialogTitle>{editing ? "Alterar Dados / Nova Senha" : "Novo Cliente"}</DialogTitle><DialogDescription>Preencha os dados do cliente. Nome e Sobrenome são obrigatórios.</DialogDescription></DialogHeader>
      <form className="space-y-4" onSubmit={save}><div className="space-y-1.5"><Label>Nome e Sobrenome</Label><Input value={draft.fullName} onChange={e => setDraft(d => ({ ...d, fullName: e.target.value }))} required /></div><div className="space-y-1.5"><Label>WhatsApp</Label><Input value={draft.whatsapp} onChange={e => setDraft(d => ({ ...d, whatsapp: e.target.value }))} type="tel" inputMode="tel" placeholder="(00) 00000-0000" required /></div><div className="space-y-1.5"><Label>Data de Nascimento</Label><Input type="date" value={draft.birthDate} onChange={e => setDraft(d => ({ ...d, birthDate: e.target.value }))} required /></div><div className="space-y-1.5"><Label>{editing ? "Nova Senha (opcional)" : "Senha"}</Label><Input type="password" value={draft.password} onChange={e => setDraft(d => ({ ...d, password: e.target.value }))} minLength={6} required={!editing} autoComplete="new-password" /></div><div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancelar</Button><Button type="submit" variant="cta" disabled={saving}>{saving && <Loader2 className="animate-spin" />} Salvar</Button></div></form>
    </DialogContent></Dialog>
    <AlertDialog open={Boolean(deleteTarget)} onOpenChange={open => !open && setDeleteTarget(null)}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Excluir cadastro?</AlertDialogTitle><AlertDialogDescription>Excluir o cadastro de {deleteTarget?.full_name}? Esta ação não pode ser desfeita.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction onClick={() => void remove()} disabled={saving}>Excluir Cadastro</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    <AlertDialog open={resetOpen} onOpenChange={open => { if (!open) { setResetOpen(false); setResetText(""); } }}><AlertDialogContent className="max-h-[95vh] overflow-y-auto"><AlertDialogHeader><AlertDialogTitle>Zerar Todos os Cadastros</AlertDialogTitle><AlertDialogDescription>Esta ação removerá os cadastros de todos os clientes. Todos precisarão realizar um novo cadastro com Nome e Sobrenome, WhatsApp e Data de Nascimento. Contas Admin e Equipe serão mantidas intactas. O histórico de pedidos não é removido diretamente por esta ação.</AlertDialogDescription></AlertDialogHeader><div className="space-y-2"><Label>Digite exatamente ZERAR CLIENTES para confirmar</Label><Input value={resetText} onChange={e => setResetText(e.target.value)} autoComplete="off" /></div><AlertDialogFooter><AlertDialogCancel disabled={resetting}>Cancelar</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => void resetAll()} disabled={resetText !== "ZERAR CLIENTES" || resetting}>{resetting ? <Loader2 className="animate-spin" /> : "Confirmar reset"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </section>;
}
