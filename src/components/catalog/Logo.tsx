import { cn } from "@/lib/utils";

export function Logo({ className, eager }: { className?: string; eager?: boolean }) {
  return (
    <span className={cn("relative inline-block", className)}>
      <span
        aria-hidden
        className="pointer-events-none absolute -inset-x-6 -inset-y-3 -z-10 bg-transparent"
      />
      <img
        src="/logo-giga.png.jpeg?v=2"
        alt="GIGA SHOPPING — Preço único R$ 7,50"
        width={949}
        height={632}
        loading={eager ? "eager" : "lazy"}
        className="block h-auto w-full rounded-lg object-contain mix-blend-lighten"
      />
    </span>
  );
}
