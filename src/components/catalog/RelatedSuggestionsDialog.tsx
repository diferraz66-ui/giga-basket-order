import { useMemo, useState } from "react";
import { ArrowRight, Minus, Plus, ShoppingBag } from "lucide-react";
import type { Product } from "@/data/catalog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatBRL } from "@/lib/order";
import type { CartItem } from "@/lib/order";

export function RelatedSuggestionsDialog({
  open,
  onOpenChange,
  products,
  cartItems,
  onAdd,
  onQuantityChange,
  onContinue,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: Product[];
  cartItems: CartItem[];
  onAdd: (product: Product) => boolean;
  onQuantityChange: (product: Product, quantity: number) => void;
  onContinue: () => void;
}) {

  const suggestions = useMemo(() => {

    const selectedCategories = new Set(
      cartItems
        .map((item) => products.find((product) => product.id === item.id)?.category)
        .filter((category): category is Product["category"] => Boolean(category)),
    );
    const available = products.filter((product) => product.status === "available");
    const sameCategory = available.filter((product) => selectedCategories.has(product.category));
    const complementary = available.filter((product) => !selectedCategories.has(product.category));
    return [...sameCategory, ...complementary].slice(0, 4);
  }, [cartItems, products]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto p-5 sm:max-w-2xl sm:p-6">
        <DialogHeader>
          <div className="mb-1 flex items-center gap-2 text-primary">
            <ShoppingBag className="size-5" />
            <span className="text-xs font-extrabold uppercase tracking-wide">Uma última olhadinha</span>
          </div>
          <DialogTitle className="font-display text-xl font-extrabold uppercase">
            Aproveite e leve também
          </DialogTitle>
          <DialogDescription>
            Sugestões relacionadas ao seu carrinho. Adicione o que quiser ou siga direto para a finalização.
          </DialogDescription>
        </DialogHeader>

        {suggestions.length > 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {suggestions.map((product) => (
              <article key={product.id} className="flex min-w-0 flex-col rounded-xl border border-border bg-card p-2.5">
                <div className="flex aspect-square items-center justify-center rounded-lg bg-white p-2">
                  <img src={product.image} alt={product.name} loading="lazy" className="max-h-full max-w-full object-contain" />
                </div>
                <p className="mt-2 line-clamp-2 min-h-9 text-xs font-bold">{product.name}</p>
                <p className="mt-1 font-display text-sm font-extrabold text-primary">{formatBRL(product.price)}</p>
                {(() => {
                  const quantity = cartItems.find((item) => item.id === product.id)?.quantity ?? 0;
                  return quantity === 0 ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-2 h-9 w-full px-2 text-xs"
                      onClick={() => onAdd(product)}
                    >
                      <Plus className="size-3.5" /> Adicionar
                    </Button>
                  ) : (
                    <div className="mt-2 flex h-9 w-full items-center justify-between rounded-full border border-border px-1">
                      <button
                        aria-label={`Diminuir ${product.name}`}
                        className="flex size-7 items-center justify-center hover:text-primary"
                        onClick={() => onQuantityChange(product, quantity - 1)}
                      >
                        <Minus className="size-3.5" />
                      </button>
                      <span className="w-6 text-center text-xs font-bold">{quantity}</span>
                      <button
                        aria-label={`Aumentar ${product.name}`}
                        className="flex size-7 items-center justify-center hover:text-primary disabled:opacity-40"
                        disabled={quantity >= 99 || (product.maxPerCustomer > 0 && quantity + 0 >= product.maxPerCustomer)}
                        onClick={() => onAdd(product)}
                      >
                        <Plus className="size-3.5" />
                      </button>
                    </div>
                  );
                })()}
              </article>
            ))}
          </div>
        ) : (
          <p className="rounded-xl bg-muted px-4 py-8 text-center text-sm text-muted-foreground">
            Não encontramos outras sugestões disponíveis agora.
          </p>
        )}

        <DialogFooter className="mt-2">
          <Button variant="cta" className="h-12 w-full text-base" onClick={onContinue}>
            Continuar para Finalização <ArrowRight className="size-4" />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
