import { useQuery } from "@tanstack/react-query";
import potes from "@/assets/produto-potes.jpg";
import luminaria from "@/assets/produto-luminaria.jpg";
import organizador from "@/assets/produto-organizador.jpg";
import pinceis from "@/assets/produto-pinceis.jpg";
import canetas from "@/assets/produto-canetas.jpg";
import cubo from "@/assets/produto-cubo.jpg";
import chaves from "@/assets/produto-chaves.jpg";
import fone from "@/assets/produto-fone.jpg";
const logoAsset = { url: "/logo-giga.png.jpeg" };
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import {
  products as fallbackProducts,
  type CategoryId,
  type Product,
  type ProductTag,
} from "@/data/catalog";
import { getPendingProductImageUrl, getProductImageUrl } from "@/lib/products.functions";

export const productImages: Record<string, string> = {
  potes,
  luminaria,
  organizador,
  pinceis,
  canetas,
  cubo,
  chaves,
  fone,
};

const validTags: ProductTag[] = ["oferta", "mais-vendido", "novidade", "destaque"];

export async function resolveProductImage(
  row: Pick<Tables<"products">, "id" | "image_key" | "image_url" | "imagens"> & { status_aprovacao?: string },
) {
  const paths = [row.image_url, ...(row.imagens ?? [])].filter((value): value is string => Boolean(value)).slice(0, 3);
  if (paths.length) {
    try {
      const fetchImage = row.status_aprovacao === "pendente" ? getPendingProductImageUrl : getProductImageUrl;
      const { imageUrl, imageUrls } = await fetchImage({ data: { productId: row.id } });
      if (imageUrls?.length) return imageUrls;
      if (imageUrl) return [imageUrl];
    } catch {
      // Keep the bundled fallback when a private photo is unavailable.
    }
  }
  const fallback = (row.image_key && productImages[row.image_key]) ||
    fallbackProducts.find((product) => product.id === row.id)?.image || logoAsset.url;
  return [fallback];
}

export async function resolvePrimaryProductImage(row: Parameters<typeof resolveProductImage>[0]) {
  const images = await resolveProductImage(row);
  return images[0] ?? logoAsset.url;
}

export function mapProduct(row: Tables<"products">, images: string[]): Product {
  const image = images[0] ?? logoAsset.url;
  const gallery = images.slice(1);
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    price: Number(row.price),
    image,
    imageKey: row.image_key,
    imagePath: row.image_url,
    images: gallery,
    dimensions: row.dimensions,
    status:
      row.status === "out_of_stock" || row.status === "hidden"
        ? (row.status as Product["status"])
        : "available",
    maxPerCustomer: row.max_per_customer,
    category: row.category as CategoryId,
    tags: row.tags.filter((tag): tag is ProductTag => validTags.includes(tag as ProductTag)),
  };
}

export function assignActiveProductNumbers<T extends { id: string; created_at?: string; status?: string }>(rows: T[]) {
  const ordered = [...rows].sort((a, b) => {
    const dateOrder = (a.created_at ?? "").localeCompare(b.created_at ?? "");
    return dateOrder || a.id.localeCompare(b.id);
  });
  return ordered.map((row, index) => ({
    ...row,
    sequence: index + 1,
  }));
}

export async function fetchAllProductRows() {
  const pageSize = 1000;
  const rows: Tables<"products">[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from("products")
      .select("*")
      .eq("status_aprovacao", "aprovado")
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) break;
    from += pageSize;
  }
  return rows;
}

export async function fetchCatalogProducts() {
  const pageSize = 1000;
  const rows: Tables<"products">[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from("products")
      .select("id, name, price, category, status, image_url, imagens, created_at, max_per_customer, description, dimensions, tags, image_key, status_aprovacao")
      .eq("status_aprovacao", "aprovado")
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as Tables<"products">[]));
    if (!data || data.length < pageSize) break;
    from += pageSize;
  }

  return Promise.all(
    rows.map(async (row) => mapProduct(row, await resolveProductImage(row))),
  );
}

export function useCatalogProducts(options: { publicCatalog?: boolean } = {}) {
  const publicCatalog = options.publicCatalog ?? false;
  const query = useQuery({
    queryKey: ["catalog-products", publicCatalog],
    queryFn: fetchCatalogProducts,
    staleTime: 60_000,
    // Não exibe produtos de exemplo na vitrine pública. Mantém o placeholder
    // legado apenas para consumidores internos do hook.
    placeholderData: publicCatalog ? undefined : fallbackProducts,
    refetchOnMount: true,
  });

  return {
    products: query.data ?? [],
    loading: query.isLoading,
    error: query.isError && !query.data,
    reload: async () => { await query.refetch(); },
  };
}
