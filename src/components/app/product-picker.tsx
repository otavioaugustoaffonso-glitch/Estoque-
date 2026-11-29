"use client";
import * as React from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { qty } from "@/lib/format";

export type PickerProduct = { id: string; name: string; internal_code: string; sku: string | null; barcode: string | null; unit: string; available: number };

/** Busca de produto por nome, código, SKU ou código de barras (leitor). */
export function ProductPicker({
  products,
  name,
  defaultValue,
  onChange,
  id = "product_id",
}: {
  products: PickerProduct[];
  name: string;
  defaultValue?: string;
  onChange?: (p: PickerProduct | null) => void;
  id?: string;
}) {
  const [selected, setSelected] = React.useState<PickerProduct | null>(products.find((p) => p.id === defaultValue) ?? null);
  const [q, setQ] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(0);
  const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const matches = React.useMemo(() => {
    const t = norm(q.trim());
    if (!t) return products.slice(0, 30);
    return products
      .filter((p) => p.barcode === q.trim() || norm(`${p.name} ${p.internal_code} ${p.sku ?? ""}`).includes(t))
      .slice(0, 30);
  }, [q, products]);

  const choose = (p: PickerProduct | null) => {
    setSelected(p);
    setOpen(false);
    setQ("");
    onChange?.(p);
  };

  if (selected) {
    return (
      <div className="flex h-9 items-center justify-between gap-2 rounded-md border border-input bg-surface px-3">
        <input type="hidden" name={name} value={selected.id} />
        <span className="min-w-0 truncate text-[13.5px] text-ink">
          {selected.name} <span className="num text-muted-foreground">· {selected.internal_code} · {qty(selected.available)} {selected.unit} disp.</span>
        </span>
        <button type="button" onClick={() => choose(null)} className="rounded-sm p-0.5 text-muted-foreground hover:text-ink" aria-label="Trocar produto">
          <X className="size-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <input type="hidden" name={name} value="" />
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" aria-hidden />
      <input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        autoComplete="off"
        value={q}
        placeholder="Buscar ou ler código de barras"
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, matches.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            if (matches[active]) choose(matches[active]);
          }
        }}
        className="h-9 w-full rounded-md border border-input bg-surface pr-3 pl-9 text-[13.5px] text-ink outline-none placeholder:text-faint focus-visible:border-brand focus-visible:shadow-[var(--lt-focus)]"
      />
      {open && (
        <ul id={`${id}-list`} role="listbox" className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-md border border-border bg-surface p-1 shadow-pop">
          {matches.length === 0 && <li className="px-2 py-2 text-[13px] text-muted-foreground">Nenhum produto encontrado.</li>}
          {matches.map((p, i) => (
            <li
              key={p.id}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(p);
              }}
              onMouseEnter={() => setActive(i)}
              className={cn("flex cursor-pointer items-center justify-between gap-3 rounded-sm px-2 py-1.5 text-[13px]", i === active && "bg-surface-2")}
            >
              <span className="min-w-0 truncate">
                <span className="text-ink">{p.name}</span> <span className="num text-muted-foreground">{p.internal_code}</span>
              </span>
              <span className="num shrink-0 text-[12px] text-muted-foreground">
                {qty(p.available)} {p.unit}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
