import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  Camera,
  Download,
  FileSpreadsheet,
  Images,
  Loader2,
  Search,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import {
  categories,
  categoryLabel,
  UNIQUE_PRICE,
  type CategoryId,
  type ProductTag,
} from "@/data/catalog";
import { formatBRL } from "@/lib/order";
import { assignActiveProductNumbers, fetchAllProductRows, resolvePrimaryProductImage, resolveProductImage } from "@/lib/products";
import { optimizeProductImage, PRODUCT_IMAGE_MAX_UPLOAD_SIZE, PRODUCT_IMAGE_SOURCE_MAX_SIZE } from "@/lib/product-image";
import { sellerSubmissionFields } from "@/lib/product-submission";
import {
  bulkPhotoDefaults,
  parseProductCsv,
  PRODUCT_CSV_TEMPLATE,
  productIdFromName,
  productNameFromFilename,
} from "@/lib/product-import";

const tagOptions: Array<{ id: ProductTag; label: string }> = [
  { id: "oferta", label: "Oferta" },
  { id: "mais-vendido", label: "Mais vendido" },
  { id: "novidade", label: "Novidade" },
  { id: "destaque", label: "Destaque" },
];

type RecordWithImage = { product: Tables<"products">; image: string };

function normalizeProductName(value: string, removeExtension = false) {
  const name = removeExtension ? value.replace(/\.[^/.]+$/, "") : value;
  return name
    .replace(/[\r\n\t\u200B]/g, " ")
    .trim()
    .replace(/[\s_-]+/g, " ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function safeFilename(filename: string) {
  return filename
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]/g, "-");
}

export function SellerProductForm({ sellerUserId, onClose, onSaved }: { sellerUserId: string; onClose: () => void; onSaved: () => Promise<void> }) {
  return <ProductForm key={sellerUserId} product={null} onClose={onClose} onSaved={onSaved} sellerMode sellerUserId={sellerUserId} />;
}

export function ProductsPanel() {
  const [records, setRecords] = useState<RecordWithImage[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Tables<"products"> | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<string | null>(null);
  const linkPhotoInput = useRef<HTMLInputElement>(null);
  const [linkPhotoSummary, setLinkPhotoSummary] = useState<{ linkedProducts: number; linkedPhotos: number; unmatched: string[] } | null>(null);
  const [linkPhotoPreview, setLinkPhotoPreview] = useState<{ groups: Array<{ number: number; product: Tables<"products"> | null; files: File[] }>; skipped: string[] } | null>(null);
  const [linkPhotoProgress, setLinkPhotoProgress] = useState(0);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [sortMode, setSortMode] = useState<"number" | "asc" | "desc">("number");
  const photoInput = useRef<HTMLInputElement>(null);
  const csvInput = useRef<HTMLInputElement>(null);

  const reload = useCallback(async () => {
    try {
      const data = await fetchAllProductRows();
      setRecords(await Promise.all(data.map(async (product) => ({ product, image: await resolvePrimaryProductImage(product) }))));
    } catch {
      toast.error("Não foi possível carregar os produtos");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const numberedRecords = assignActiveProductNumbers(records.map(({ product, image }) => ({ ...product, image }))).map(({ image, sequence, ...product }) => ({
    product,
    image,
    sequence,
  }));
  const visibleRecords = numberedRecords.filter(({ product, sequence }) => {
    const normalizedQuery = query.trim().toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const normalizedName = product.name.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const matchesQuery = !normalizedQuery || normalizedName.includes(normalizedQuery) || String(sequence ?? "").includes(normalizedQuery) || String(sequence ?? "").padStart(2, "0").includes(normalizedQuery);
    const matchesVisibility = categoryFilter === "hidden" ? product.status === "hidden" : categoryFilter === "all" || product.category === categoryFilter;
    return matchesQuery && matchesVisibility;
  }).sort((a, b) => sortMode === "asc" ? a.product.name.localeCompare(b.product.name, "pt-BR") : sortMode === "desc" ? b.product.name.localeCompare(a.product.name, "pt-BR") : (a.sequence ?? Number.MAX_SAFE_INTEGER) - (b.sequence ?? Number.MAX_SAFE_INTEGER));
  async function changeVisibility(product: Tables<"products">, hidden: boolean) {
    const { error } = await supabase.from("products").update({ status: hidden ? "hidden" : "available" }).eq("id", product.id);
    if (error) toast.error("Não foi possível alterar a visibilidade do produto");
    else { toast.success(hidden ? `${product.name} ocultado da vitrine` : `${product.name} reexibido na vitrine`); await reload(); }
  }

  async function remove(product: Tables<"products">) {
    if (!window.confirm(`Excluir ${product.name}?`)) return;
    const { error } = await supabase.from("products").delete().eq("id", product.id);
    if (error) toast.error("Não foi possível excluir o produto");
    else {
      toast.success("Produto excluído");
      await reload();
    }
  }

  function downloadCsvTemplate() {
    const url = URL.createObjectURL(
      new Blob(["\uFEFF", PRODUCT_CSV_TEMPLATE], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "modelo-produtos-giga.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function importCsv(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBulkProgress("Lendo e validando o CSV...");
    try {
      const result = parseProductCsv(await file.text());
      if (result.errors.length) {
        toast.error(result.errors.slice(0, 3).join(" · "));
        return;
      }
      const { error } = await supabase.from("products").insert(
        result.rows.map((row) => ({
          id: productIdFromName(row.name),
          name: row.name,
          description: row.description,
          price: row.price,
          category: row.category,
          dimensions: row.dimensions,
          max_per_customer: row.maxPerCustomer,
          tags: row.tags,
          status: row.status,
          image_key: null,
          image_url: null,
        })),
      );
      if (error) throw error;
      toast.success(`${result.rows.length} produto(s) importado(s) com sucesso`);
      await reload();
    } catch {
      toast.error("Não foi possível importar o CSV. Confira o arquivo e tente novamente.");
    } finally {
      setBulkProgress(null);
    }
  }

  async function linkPhotosByNumber(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!files.length) return;
    const grouped = new Map<number, File[]>();
    const skipped: string[] = [];
    const extractNumber = (fileName: string) => {
      const match = fileName.trim().match(/^0*(\d+)/);
      const number = match ? Number.parseInt(match[1]!, 10) : NaN;
      return Number.isSafeInteger(number) && number > 0 ? number : null;
    };
    const variantRank = (file: File) => {
      const base = file.name.replace(/\.[^.]+$/, "").trim();
      const suffix = base.replace(/^0*\d+/, "");
      const variant = suffix.match(/^\s*\((\d+)\)/)?.[1] ?? suffix.match(/^[-_ ](\d+)$/)?.[1];
      return variant ? Number(variant) : 0;
    };
    for (const file of files) {
      if (!file.type.startsWith("image/")) { skipped.push(file.name); continue; }
      const number = extractNumber(file.name);
      if (number === null) { skipped.push(file.name); continue; }
      const list = grouped.get(number) ?? [];
      list.push(file);
      grouped.set(number, list);
    }
    for (const [number, list] of grouped) {
      list.sort((a, b) => variantRank(a) - variantRank(b) || a.name.localeCompare(b.name, "pt-BR", { numeric: true }));
      if (list.length > 3) { skipped.push(...list.slice(3).map(f => f.name)); grouped.set(number, list.slice(0, 3)); }
    }
    setLinkPhotoProgress(0);
    setLinkPhotoSummary(null);
    setBulkProgress("Consultando produtos e sua numeração atual...");
    let databaseProducts: Tables<"products">[];
    try { databaseProducts = await fetchAllProductRows(); }
    catch { setBulkProgress(null); toast.error("Não foi possível consultar todos os produtos do estoque"); return; }
    const numberedProducts = assignActiveProductNumbers(databaseProducts);
    const productByNumber = new Map<number, Tables<"products">>();
    numberedProducts.forEach(product => { if (product.sequence !== null) productByNumber.set(product.sequence, product); });
    const groups = [...grouped.entries()].sort((a, b) => a[0] - b[0]).map(([number, group]) => ({ number, product: productByNumber.get(number) ?? null, files: group }));
    setLinkPhotoPreview({ groups, skipped });
    setBulkProgress(null);
  }

  async function confirmLinkPhotos() {
    if (!linkPhotoPreview) return;
    setBulkProgress("Enviando fotos para o Storage...");
    setLinkPhotoProgress(0);
    const skipped = [...linkPhotoPreview.skipped];
    let linkedPhotos = 0;
    let linkedProducts = 0;
    const total = linkPhotoPreview.groups.reduce((sum, g) => sum + g.files.length, 0);
    let processed = 0;
    for (const group of linkPhotoPreview.groups) {
      if (!group.product) { skipped.push(...group.files.map(f => f.name)); processed += group.files.length; continue; }
      const uploadedPaths: string[] = [];
      try {
        const uploaded = await Promise.all(group.files.map(async file => {
          const optimized = await optimizeProductImage(file);
          if (optimized.size > PRODUCT_IMAGE_MAX_UPLOAD_SIZE) throw new Error("Imagem acima de 600 KB após otimização");
          const path = `${group.product!.id}/${crypto.randomUUID()}-${safeFilename(optimized.name)}`;
          const { error } = await supabase.storage.from("product-images").upload(path, optimized, { contentType: optimized.type });
          if (error) throw error;
          uploadedPaths.push(path);
          return path;
        }));
        const { error } = await supabase.from("products").update({ image_url: uploaded[0]!, image_key: null, imagens: uploaded.slice(1, 3) }).eq("id", group.product.id);
        if (error) throw error;
        linkedPhotos += uploaded.length;
        linkedProducts += 1;
      } catch {
        if (uploadedPaths.length) await supabase.storage.from("product-images").remove(uploadedPaths);
        skipped.push(...group.files.map(f => f.name));
      }
      processed += group.files.length;
      setLinkPhotoProgress(total ? Math.round(processed / total * 100) : 100);
      setBulkProgress(`Vinculando produto Nº ${group.number}...`);
    }
    setBulkProgress(null);
    setLinkPhotoPreview(null);
    await reload();
    setLinkPhotoSummary({ linkedProducts, linkedPhotos, unmatched: skipped });
    if (skipped.length) toast.warning(`${skipped.length} arquivo(s) excedente(s), sem produto ou com falha no vínculo`);
    if (linkedPhotos) toast.success(`✅ ${linkedPhotos} foto(s) vinculada(s) em ${linkedProducts} produto(s)!`);
  }

  async function importPhotos(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!files.length) return;
    let created = 0;
    let failed = 0;

    for (const [index, file] of files.entries()) {
      setBulkProgress(`Otimizando e cadastrando foto ${index + 1} de ${files.length}...`);
      if (!file.type.startsWith("image/") || file.size > PRODUCT_IMAGE_SOURCE_MAX_SIZE) {
        failed += 1;
        continue;
      }
      try {
        const optimized = await optimizeProductImage(file);
        if (optimized.size > PRODUCT_IMAGE_MAX_UPLOAD_SIZE) throw new Error("Imagem acima de 600 KB após otimização");
        const name = productNameFromFilename(file.name);
        const id = productIdFromName(name);
        const path = `${id}/${crypto.randomUUID()}-${safeFilename(optimized.name)}`;
        const { error: uploadError } = await supabase.storage
          .from("product-images")
          .upload(path, optimized, { contentType: optimized.type });
        if (uploadError) throw uploadError;
        const defaults = bulkPhotoDefaults();
        const { error: insertError } = await supabase.from("products").insert({
          id,
          name,
          description: "",
          price: defaults.price,
          category: defaults.category,
          dimensions: "",
          max_per_customer: defaults.maxPerCustomer,
          tags: defaults.tags,
          status: defaults.status,
          image_key: null,
          image_url: path,
        });
        if (insertError) {
          await supabase.storage.from("product-images").remove([path]);
          throw insertError;
        }
        created += 1;
      } catch {
        failed += 1;
      }
    }

    setBulkProgress(null);
    if (created) {
      toast.success(`${created} produto(s) cadastrado(s) na categoria Novidades`);
      await reload();
    }
    if (failed)
      toast.error(`${failed} foto(s) não foram cadastradas. Use imagens válidas de até 20 MB; elas serão otimizadas automaticamente para até 600 KB.`);
  }

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="w-full text-sm text-muted-foreground sm:w-auto">
          {records.length} produtos cadastrados
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={bulkProgress !== null}
            onClick={downloadCsvTemplate}
          >
            <Download /> Baixar modelo CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={bulkProgress !== null}
            onClick={() => csvInput.current?.click()}
          >
            <FileSpreadsheet /> Importar CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={bulkProgress !== null}
            onClick={() => photoInput.current?.click()}
          >
            <Images /> Cadastro Rápido por Fotos (Lote)
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={bulkProgress !== null || loading}
            onClick={() => linkPhotoInput.current?.click()}
          >
            🔢 Vincular Fotos por Número
          </Button>
          <Button
            variant="cta"
            size="sm"
            disabled={bulkProgress !== null}
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            <Plus /> Novo produto
          </Button>
        </div>
        <input
          ref={csvInput}
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          onChange={(event) => void importCsv(event)}
          aria-label="Selecionar CSV de produtos"
        />
        <input
          ref={photoInput}
          type="file"
          accept="image/*"
          multiple
          className="sr-only"
          onChange={(event) => void importPhotos(event)}
          aria-label="Selecionar fotos para cadastro em lote"
        />
        <input
          ref={linkPhotoInput}
          type="file"
          accept="image/*"
          multiple
          className="sr-only"
          onChange={(event) => void linkPhotosByNumber(event)}
          aria-label="Selecionar fotos para vincular aos produtos por número"
        />
      </div>
      {bulkProgress && (
        <p role="status" className="mb-4 flex items-center gap-2 rounded-lg bg-muted p-3 text-sm">
          <Loader2 className="size-4 animate-spin text-primary" />
          {bulkProgress}
          <span className="sr-only">Processamento em andamento</span>
        </p>
      )}
      {bulkProgress && (
        <div className="mb-4 space-y-1">
          <div className="flex justify-between text-xs text-muted-foreground"><span>Progresso do processamento</span><span>{linkPhotoProgress}%</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Progresso do processamento em lote" aria-valuemin={0} aria-valuemax={100} aria-valuenow={linkPhotoProgress}>
            <div className="h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${linkPhotoProgress}%` }} />
          </div>
        </div>
      )}
      <Dialog open={linkPhotoPreview !== null} onOpenChange={(open)=>!open&&setLinkPhotoPreview(null)}>
        <DialogContent className="max-h-[85vh] max-w-xl overflow-y-auto">
          <DialogHeader><DialogTitle>Prévia da vinculação de fotos</DialogTitle></DialogHeader>
          {linkPhotoPreview && <div className="space-y-4">
            {linkPhotoPreview.groups.map(group=><div key={group.number} className="rounded-lg border p-3">
              <p className="text-sm font-semibold">Nº {group.number} · {group.product?.name??"Produto não encontrado"} — {group.files.length} foto(s)</p>
              <ul className="mt-2 list-disc pl-5 text-xs">{group.files.map(file=><li key={file.name} className="break-all">{file.name}</li>)}</ul>
              {!group.product&&<p className="mt-2 text-xs text-destructive">Não existe produto com este número.</p>}
            </div>)}
            {linkPhotoPreview.skipped.length>0&&<div className="rounded-lg border border-amber-500 p-3 text-sm"><p className="font-semibold">Aviso: {linkPhotoPreview.skipped.length} arquivo(s) não serão enviados</p><ul className="mt-1 list-disc pl-5">{linkPhotoPreview.skipped.map((name,i)=><li key={name+i} className="break-all">{name}</li>)}</ul></div>}
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={()=>setLinkPhotoPreview(null)}>Cancelar</Button><Button disabled={!linkPhotoPreview.groups.some(g=>g.product&&g.files.length)} onClick={()=>void confirmLinkPhotos()}>Confirmar envio</Button></div>
          </div>}
        </DialogContent>
      </Dialog>
      <Dialog open={linkPhotoSummary !== null} onOpenChange={(open) => !open && setLinkPhotoSummary(null)}>
        <DialogContent className="max-h-[85vh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Resultado da vinculação de fotos</DialogTitle>
          </DialogHeader>
          {linkPhotoSummary && (
            <div className="space-y-4">
              <p className="rounded-xl bg-green-50 p-4 text-sm font-bold text-green-800 dark:bg-green-950 dark:text-green-200">
                ✅ {linkPhotoSummary.linkedPhotos} foto(s) vinculada(s) em {linkPhotoSummary.linkedProducts} produto(s) com sucesso!
              </p>
              {linkPhotoSummary.unmatched.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-sm font-semibold">
                    ⚠️ {linkPhotoSummary.unmatched.length} fotos não encontraram produto correspondente
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Somente arquivos sem correspondência, excedentes ou com falha aparecem nesta lista.
                  </p>
                  <ul className="max-h-64 space-y-1 overflow-y-auto rounded-lg border border-border p-3 text-sm">
                    {linkPhotoSummary.unmatched.map((filename, index) => (
                      <li key={`${filename}-${index}`} className="break-all">{filename}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Todas as imagens selecionadas foram vinculadas com sucesso.</p>
              )}
              <div className="flex justify-end">
                <Button onClick={() => setLinkPhotoSummary(null)}>Concluir</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      {loading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="animate-spin text-primary" />
        </div>
      ) : (
        <>
        <div className="mb-4 grid gap-2 sm:grid-cols-[minmax(220px,1fr)_220px_220px]">
          <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="🔍 Buscar por nº ou nome do produto..." className="pl-9" aria-label="Buscar por número ou nome do produto" /></div>
          <Select value={categoryFilter} onValueChange={setCategoryFilter}><SelectTrigger><SelectValue placeholder="Todas as Categorias" /></SelectTrigger><SelectContent><SelectItem value="all">Todas as Categorias</SelectItem><SelectItem value="hidden">Somente Ocultos</SelectItem>{categories.map((item) => <SelectItem key={item.id} value={item.id}>{item.label}</SelectItem>)}</SelectContent></Select>
          <Select value={sortMode} onValueChange={(value) => setSortMode(value as "number" | "asc" | "desc")}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="number">Numeração (01 → 99)</SelectItem><SelectItem value="asc">Ordem Alfabética (A → Z)</SelectItem><SelectItem value="desc">Inversa (Z → A)</SelectItem></SelectContent></Select>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {visibleRecords.map(({ product, image, sequence }) => (
            <article
              key={product.id}
              className="flex gap-3 rounded-2xl border border-border bg-card p-3"
            >
              <img
                src={image}
                alt=""
                className="size-24 shrink-0 rounded-xl border border-border object-contain p-1"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">{sequence !== null ? <span className="rounded-lg bg-primary px-2 py-1 text-sm font-extrabold text-primary-foreground">{String(sequence).padStart(2, "0")}</span> : <span className="rounded bg-muted px-2 py-1 text-[10px]">SEM Nº</span>}<h3 className="font-bold leading-tight">{product.name}</h3></div>
                  <span
                    className={`shrink-0 rounded-md px-2 py-1 text-[10px] font-bold ${product.status === "available" ? "bg-secondary text-secondary-foreground" : product.status === "hidden" ? "bg-muted text-muted-foreground" : "bg-destructive text-destructive-foreground"}`}
                  >
                    {product.status === "available"
                      ? "Disponível"
                      : product.status === "hidden"
                        ? "Oculto"
                        : "Esgotado"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {categoryLabel(product.category as CategoryId)}
                </p>
                <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
                  {product.dimensions}
                </p>
                <p className="mt-2 font-display text-lg font-extrabold text-primary">
                  {formatBRL(Number(product.price))}
                </p>
                <div className="mt-2 flex flex-wrap gap-1">
                  <Button size="sm" variant={product.status === "hidden" ? "secondary" : "outline"} onClick={() => void changeVisibility(product, product.status !== "hidden")}>{product.status === "hidden" ? "Reexibir" : "Ocultar"}</Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditing(product);
                      setFormOpen(true);
                    }}
                  >
                    <Pencil /> Editar
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    onClick={() => void remove(product)}
                  >
                    <Trash2 /> Excluir
                  </Button>
                </div>
              </div>
            </article>
          ))}
          {visibleRecords.length === 0 && <p className="col-span-full rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Nenhum produto encontrado com esses filtros.</p>}
        </div>
        </>
      )}
      {formOpen && (
        <ProductForm
          key={editing?.id ?? "new"}
          product={editing}
          onClose={() => setFormOpen(false)}
          onSaved={async () => {
            setFormOpen(false);
            await reload();
          }}
        />
      )}
    </section>
  );
}

function ProductForm({
  product,
  onClose,
  onSaved,
  sellerMode = false,
  sellerUserId,
}: {
  product: Tables<"products"> | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
  sellerMode?: boolean;
  sellerUserId?: string;
}) {
  const [name, setName] = useState(product?.name ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [price, setPrice] = useState(sellerMode ? String(UNIQUE_PRICE).replace(".", ",") : String(product?.price ?? UNIQUE_PRICE).replace(".", ","));
  const [category, setCategory] = useState(product?.category ?? "cozinha");
  const [dimensions, setDimensions] = useState(product?.dimensions ?? "");
  const [maxPerCustomer, setMaxPerCustomer] = useState(product?.max_per_customer ? String(product.max_per_customer) : "");
  const [status, setStatus] = useState(product?.status ?? "available");
  const [tags, setTags] = useState<ProductTag[]>((product?.tags ?? []) as ProductTag[]);
  const [selectedFiles, setSelectedFiles] = useState<Array<File | null>>([null, null, null]);
  const [removedExisting, setRemovedExisting] = useState<boolean[]>([false, false, false]);
  const [previews, setPreviews] = useState<Array<string | null>>([null, null, null]);
  const [photoOrder, setPhotoOrder] = useState<number[]>([0, 1, 2]);
  const [busy, setBusy] = useState(false);
  const [processingIndex, setProcessingIndex] = useState<number | null>(null);
  const cameraRefs = [useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null)];
  const galleryRefs = [useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null), useRef<HTMLInputElement>(null)];
  const existingImages = [product?.image_url ?? null, ...(product?.imagens ?? [])].filter((value): value is string => Boolean(value)).slice(0, 3);
  const [existingImageUrls, setExistingImageUrls] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    if (!product) {
      setExistingImageUrls([]);
      return () => { active = false; };
    }
    void resolveProductImage(product).then(urls => {
      if (active) setExistingImageUrls(urls);
    });
    return () => { active = false; };
  }, [product]);

  useEffect(() => {
    return () => previews.forEach(preview => { if (preview) URL.revokeObjectURL(preview); });
  }, [previews]);

  async function selectImage(index: number, event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0];
    event.target.value = "";
    if (!selected) return;
    if (!selected.type.startsWith("image/") || selected.size > PRODUCT_IMAGE_SOURCE_MAX_SIZE) {
      toast.error("Selecione uma imagem válida de até 20 MB.");
      return;
    }
    setProcessingIndex(index);
    try {
      const optimized = await optimizeProductImage(selected);
      if (optimized.size > PRODUCT_IMAGE_MAX_UPLOAD_SIZE) throw new Error("A imagem otimizada ultrapassou 600 KB. Escolha outra foto.");
      setSelectedFiles(current => current.map((file, i) => i === index ? optimized : file));
      setRemovedExisting(current => current.map((removed, i) => i === index ? false : removed));
      setPreviews(current => {
        const previous = current[index];
        if (previous) URL.revokeObjectURL(previous);
        return current.map((preview, i) => i === index ? URL.createObjectURL(optimized) : preview);
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível preparar a foto.");
    } finally {
      setProcessingIndex(null);
    }
  }

  function removeSelectedImage(index: number) {
    setSelectedFiles(current => current.map((file, i) => i === index ? null : file));
    setRemovedExisting(current => current.map((removed, i) => i === index ? true : removed));
    setPreviews(current => {
      const previous = current[index];
      if (previous) URL.revokeObjectURL(previous);
      return current.map((preview, i) => i === index ? null : preview);
    });
  }

  function makeMainImage(index: number) {
    if (index === 0) return;
    setPhotoOrder(current => {
      const next = [...current];
      if (next[index] === undefined) return current;
      const [selected] = next.splice(index, 1);
      if (selected === undefined) return current;
      next.unshift(selected);
      return next;
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const numericPrice = sellerMode ? UNIQUE_PRICE : Number(price.replace(",", "."));
    const numericLimit = maxPerCustomer.trim() === "" ? 0 : Number(maxPerCustomer);
    if (!Number.isInteger(numericLimit) || numericLimit < 0) {
      toast.error("O limite por cliente deve ser um número inteiro igual ou maior que zero");
      return;
    }
    if (!name.trim() || !description.trim() || (!sellerMode && !dimensions.trim()) ||
      !Number.isFinite(numericPrice) || numericPrice < 0 ||
      ((sellerMode || !product) && (sellerMode && !sellerUserId || !(selectedFiles[0] || (!removedExisting[0] && existingImages[0]))))) {
      toast.error((sellerMode || !product) ? "Preencha os dados obrigatórios e adicione a Foto 1 (principal)." : "Preencha nome, descrição, dimensões e um preço válido");
      return;
    }
    if (selectedFiles.some(file => file && file.size > PRODUCT_IMAGE_MAX_UPLOAD_SIZE)) {
      toast.error("Cada imagem deve ter até 600 KB após a otimização.");
      return;
    }
    setBusy(true);
    if (sellerMode && (!sellerUserId || product)) {
      setBusy(false);
      toast.error("O vendedor pode cadastrar somente produtos novos.");
      return;
    }
    const id = product?.id ?? (sellerMode ? `seller-${crypto.randomUUID()}` : productIdFromName(name));
    const uploadedPaths: string[] = [];
    try {
      const paths: Array<string | null> = [null, null, null];
      for (let slot = 0; slot < 3; slot += 1) {
        const index = photoOrder[slot];
        if (index === undefined) continue;
        const selectedFile = selectedFiles[index];
        const existingPath = existingImages[index];
        if (removedExisting[index] && !selectedFile) continue;
        if (selectedFile) {
          const path = `${sellerMode ? `${sellerUserId}/` : ""}${id}/${crypto.randomUUID()}-${safeFilename(selectedFile.name)}`;
          const { error } = await supabase.storage.from("product-images").upload(path, selectedFile, { contentType: selectedFile.type });
          if (error) throw error;
          uploadedPaths.push(path);
          paths[slot] = path;
        } else if (existingPath) {
          paths[slot] = existingPath;
        }
      }
      const normalizedPaths = paths.filter((value): value is string => Boolean(value)).slice(0, 3);
      const imagePath = normalizedPaths[0] ?? null;
      const payload = {
        id,
        name: name.trim(),
        description: description.trim(),
        price: numericPrice,
        category,
        dimensions: dimensions.trim(),
        status: sellerMode ? "available" : status,
        tags: sellerMode ? [] : tags,
        image_url: imagePath,
        image_key: null,
        imagens: normalizedPaths.slice(1),
        max_per_customer: sellerMode ? 0 : numericLimit,
      };
      const { error } = sellerMode && sellerUserId
        ? await supabase.from("products").insert({ ...payload, ...sellerSubmissionFields(sellerUserId) })
        : await supabase.from("products").upsert(payload);
      if (error) throw error;
      toast.success(sellerMode ? "Produto enviado com sucesso! Aguardando validação do Admin para aparecer na vitrine." : product ? "Produto atualizado" : "Produto cadastrado");
      await onSaved();
    } catch (error) {
      if (uploadedPaths.length) await supabase.storage.from("product-images").remove(uploadedPaths);
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar o produto. Confira se sua autorização continua ativa.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[94vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{sellerMode ? "Incluir Produto" : product ? "Editar produto" : "Novo produto"}</DialogTitle>
        </DialogHeader>
        <section className="space-y-3 rounded-2xl border border-primary/20 bg-primary/5 p-4">
          <div>
            <p className="font-display text-sm font-extrabold uppercase">Fotos do produto</p>
            <p className="text-xs text-muted-foreground">Adicione até 3 fotos. A primeira é a principal. Use a câmera ou a galeria. As imagens são otimizadas sem remoção de fundo por IA.</p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[0, 1, 2].map(slot => {
              const index = photoOrder[slot];
              if (index === undefined) return null;
              const preview = previews[index];
              const path = removedExisting[index] ? null : existingImages[index];
              return <div key={index} className="space-y-2 rounded-xl border border-border bg-background p-2">
                <p className="text-xs font-bold">{slot === 0 ? "Foto principal" : `Foto adicional ${slot + 1}`}</p>
                <div className="flex aspect-square items-center justify-center overflow-hidden rounded-lg border border-dashed bg-card">
                  {preview ? <img src={preview} alt={`Prévia da foto ${index + 1}`} className="size-full object-contain" />
                    : existingImageUrls[index] ? <img src={existingImageUrls[index]} alt={`Foto atual ${index + 1}`} className="size-full object-contain" />
                    : <span className="px-2 text-center text-xs text-muted-foreground">{path ? "Carregando foto..." : "Sem foto"}</span>}
                </div>
                <input ref={cameraRefs[index]} type="file" accept="image/*" capture="environment" className="sr-only" onChange={event => void selectImage(index, event)} aria-label={`Tirar foto ${index + 1}`} />
                <input ref={galleryRefs[index]} type="file" accept="image/*" className="sr-only" onChange={event => void selectImage(index, event)} aria-label={`Escolher foto ${index + 1} da galeria`} />
                <div className="grid grid-cols-2 gap-1">
                  <Button type="button" size="sm" variant="outline" onClick={() => cameraRefs[index]?.current?.click()} disabled={busy || processingIndex !== null}><Camera /> Câmera</Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => galleryRefs[index]?.current?.click()} disabled={busy || processingIndex !== null}><Images /> Galeria</Button>
                </div>
                {slot > 0 && (path || preview) && <Button type="button" size="sm" variant="ghost" className="w-full" onClick={() => makeMainImage(slot)} disabled={busy}>Tornar principal</Button>}
                <Button type="button" size="sm" variant="ghost" className="w-full" onClick={() => removeSelectedImage(index)} disabled={(!preview && !path) || busy}>Remover foto</Button>
                {processingIndex === index && <p className="text-center text-xs text-muted-foreground">Otimizando...</p>}
              </div>;
            })}
          </div>
          <p className="text-xs text-muted-foreground">Até 1200 × 1200 pixels, WebP/JPEG. Fotos originais de até 20 MB são otimizadas para até 600 KB antes do envio.</p>
        </section>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="product-name">Nome</Label>
            <Input
              id="product-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="product-description">Descrição completa</Label>
            <textarea
              id="product-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
              rows={3}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="product-price">Preço (R$)</Label>
            <Input id="product-price" value={sellerMode ? "7,50" : price} onChange={(e) => setPrice(e.target.value)} readOnly={sellerMode} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="product-category">Categoria</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger id="product-category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {categories.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="product-dimensions">Tamanho / Dimensões</Label>
            <Input
              id="product-dimensions"
              value={dimensions}
              onChange={(e) => setDimensions(e.target.value)}
              placeholder="Ex.: Aproximadamente 20 × 15 cm"
              required={!sellerMode}
            />
          </div>
          {!sellerMode && <div className="space-y-1.5">
            <Label htmlFor="product-limit">Limite máximo por cliente</Label>
            <Input
              id="product-limit"
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              value={maxPerCustomer}
              onChange={(e) => setMaxPerCustomer(e.target.value)}
              placeholder="0 = sem limite"
            />
            <p className="text-xs text-muted-foreground">
              Vazio ou 0: sem limite. O histórico de pedidos não cancelados conta no limite.
            </p>
          </div>}
          {!sellerMode && <div className="space-y-1.5">
            <Label htmlFor="product-status">Status</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger id="product-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="available">Disponível</SelectItem>
                <SelectItem value="out_of_stock">Esgotado</SelectItem>
                <SelectItem value="hidden">Oculto (fora da vitrine)</SelectItem>
              </SelectContent>
            </Select>
          </div>}
          {!sellerMode && <fieldset className="sm:col-span-2">
            <legend className="mb-2 text-sm font-medium">Seções da vitrine</legend>
            <div className="grid grid-cols-2 gap-3">
              {tagOptions.map((tag) => (
                <label key={tag.id} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={tags.includes(tag.id)}
                    onCheckedChange={(checked) =>
                      setTags((current) =>
                        checked ? [...current, tag.id] : current.filter((item) => item !== tag.id),
                      )
                    }
                  />
                  {tag.label}
                </label>
              ))}
            </div>
          </fieldset>}
          {sellerMode && <p className="sm:col-span-2 rounded-lg bg-muted p-3 text-sm text-muted-foreground">Aguardando aprovação do Admin antes da publicação na vitrine.</p>}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" variant="cta" disabled={busy || processingIndex !== null}>
              {busy && <Loader2 className="animate-spin" />}{" "}
              {busy ? "Enviando..." : sellerMode ? "Enviar para aprovação" : "Salvar produto"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}


export function ProductAdminEditor({ product, onClose, onSaved }: { product: Tables<"products">; onClose: () => void; onSaved: () => Promise<void> }) {
  return <ProductForm key={product.id} product={product} onClose={onClose} onSaved={onSaved} />;
}
