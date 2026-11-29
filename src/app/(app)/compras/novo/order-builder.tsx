"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { createPurchaseOrderAction } from "@/app/actions/purchasing";
import { Field } from "@/components/app/form";
import { ProductPicker, type PickerProduct } from "@/components/app/product-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { money, qty } from "@/lib/format";

type P = PickerProduct & { unit_cost: number; recommended_qty: number; suggested_supplier_id: string | null };
type Line = { key: number; product_id: string; quantity: string; unit_price: string };

const parse = (s: string) => {
  const t = s.trim();
  if (!t) return NaN;
  return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
};

export function OrderBuilder({
  suppliers,
  warehouses,
  products,
  priceMap,
  initialSupplier,
  initialItems,
  requestIds,
  needsApproval,
}: {
  suppliers: { id: string; name: string; declared_lead_time_days: number | null }[];
  warehouses: { id: string; name: string; is_default: boolean }[];
  products: P[];
  priceMap: Record<string, number>;
  initialSupplier: string;
  initialItems: { product_id: string; quantity: number }[];
  requestIds: string[];
  needsApproval: boolean;
}) {
  const router = useRouter();
  const [supplier, setSupplier] = React.useState(initialSupplier);
  const [warehouse, setWarehouse] = React.useState(warehouses.find((w) => w.is_default)?.id ?? warehouses[0]?.id ?? "");
  const [expected, setExpected] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, start] = React.useTransition();
  const byId = React.useMemo(() => Object.fromEntries(products.map((p) => [p.id, p])), [products]);
  const priceFor = React.useCallback((pid: string, sid = supplier) => priceMap[`${sid}:${pid}`] ?? byId[pid]?.unit_cost ?? 0, [priceMap, byId, supplier]);
  const [lines, setLines] = React.useState<Line[]>(() =>
    initialItems.map((i, k) => ({ key: k, product_id: i.product_id, quantity: String(i.quantity), unit_price: String(priceMap[`${initialSupplier}:${i.product_id}`] ?? byId[i.product_id]?.unit_cost ?? 0) })),
  );
  const [pickerKey, setPickerKey] = React.useState(0);

  const supplierProducts = supplier ? products.filter((p) => priceMap[`${supplier}:${p.id}`] !== undefined) : [];
  const total = lines.reduce((s, l) => s + (parse(l.quantity) || 0) * (parse(l.unit_price) || 0), 0);

  const addProduct = (p: PickerProduct | null) => {
    if (!p) return;
    if (lines.some((l) => l.product_id === p.id)) {
      toast.info("Produto já está no pedido.");
    } else {
      const full = byId[p.id];
      setLines((ls) => [...ls, { key: Date.now(), product_id: p.id, quantity: full.recommended_qty > 0 ? String(full.recommended_qty) : "", unit_price: String(priceFor(p.id)) }]);
    }
    setPickerKey((k) => k + 1);
  };

  const submit = () => {
    setError(null);
    if (!supplier) return setError("Selecione o fornecedor.");
    if (lines.length === 0) return setError("Inclua ao menos um item.");
    const items = lines.map((l) => ({ product_id: l.product_id, quantity: parse(l.quantity), unit_price: parse(l.unit_price) }));
    if (items.some((i) => !(i.quantity > 0))) return setError("Informe quantidades maiores que zero.");
    if (items.some((i) => !(i.unit_price >= 0))) return setError("Informe preços válidos.");
    start(async () => {
      const r = await createPurchaseOrderAction({
        supplier_id: supplier,
        warehouse_id: warehouse,
        expected_at: expected || null,
        notes: notes || null,
        source: "manual",
        items,
        request_ids: requestIds,
      });
      if (!r.ok) return setError(r.error);
      toast.success(needsApproval ? "Pedido criado e enviado para aprovação." : "Pedido criado.");
      router.push(`/compras/${r.data}`);
    });
  };

  return (
    <div className="rounded-lg border border-border bg-surface shadow-xs">
      <div className="grid gap-4 p-5 sm:grid-cols-3">
        {error && (
          <div role="alert" className="rounded-md border border-[#efc9c4] bg-critical-bg px-3 py-2 text-[13px] text-critical sm:col-span-3">
            {error}
          </div>
        )}
        <Field label="Fornecedor" htmlFor="supplier" required className="sm:col-span-3">
          <NativeSelect
            id="supplier"
            value={supplier}
            onChange={(e) => {
              const sid = e.target.value;
              setSupplier(sid);
              setLines((ls) => ls.map((l) => ({ ...l, unit_price: String(priceFor(l.product_id, sid)) })));
            }}
          >
            <option value="">Selecione</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Entregar em" htmlFor="warehouse">
          <NativeSelect id="warehouse" value={warehouse} onChange={(e) => setWarehouse(e.target.value)}>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Entrega prevista" htmlFor="expected" hint="Se vazio, usa o prazo do fornecedor ao enviar.">
          <Input id="expected" type="date" value={expected} onChange={(e) => setExpected(e.target.value)} />
        </Field>
        <Field label="Observações" htmlFor="notes">
          <Textarea id="notes" rows={1} value={notes} onChange={(e) => setNotes(e.target.value)} className="min-h-9" />
        </Field>
      </div>

      <div className="border-t border-border">
        <div className="flex items-center justify-between px-5 pt-4 pb-2">
          <h2 className="text-[13.5px] font-semibold text-ink">Itens</h2>
          {supplierProducts.length > 0 && (
            <button
              type="button"
              className="text-[12.5px] font-medium text-brand hover:underline"
              onClick={() => {
                const add = supplierProducts.filter((p) => p.recommended_qty > 0 && !lines.some((l) => l.product_id === p.id));
                if (!add.length) return toast.info("Nenhuma recomendação pendente para este fornecedor.");
                setLines((ls) => [...ls, ...add.map((p, i) => ({ key: Date.now() + i, product_id: p.id, quantity: String(p.recommended_qty), unit_price: String(priceFor(p.id)) }))]);
              }}
            >
              Adicionar recomendações deste fornecedor
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-y border-border bg-surface-2/60 text-left text-[11.5px] tracking-[0.02em] text-muted-foreground uppercase">
                <th className="px-5 py-2 font-medium">Produto</th>
                <th className="w-32 px-2 py-2 text-right font-medium">Quantidade</th>
                <th className="w-36 px-2 py-2 text-right font-medium">Preço unit. (R$)</th>
                <th className="w-32 px-2 py-2 text-right font-medium">Subtotal</th>
                <th className="w-12 px-2 py-2" />
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => {
                const p = byId[l.product_id];
                const sub = (parse(l.quantity) || 0) * (parse(l.unit_price) || 0);
                return (
                  <tr key={l.key} className="border-b border-border">
                    <td className="px-5 py-2">
                      <div className="font-medium text-ink">{p?.name}</div>
                      <div className="num text-[11.5px] text-muted-foreground">
                        {p?.internal_code} · disponível {qty(p?.available)} {p?.unit}
                        {p && p.recommended_qty > 0 && ` · sugerido ${qty(p.recommended_qty)}`}
                      </div>
                    </td>
                    <td className="px-2 py-2">
                      <Input aria-label={`Quantidade de ${p?.name}`} className="num text-right" inputMode="decimal" value={l.quantity} onChange={(e) => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, quantity: e.target.value } : x)))} />
                    </td>
                    <td className="px-2 py-2">
                      <Input aria-label={`Preço de ${p?.name}`} className="num text-right" inputMode="decimal" value={l.unit_price} onChange={(e) => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, unit_price: e.target.value } : x)))} />
                    </td>
                    <td className="num px-2 py-2 text-right">{money(sub)}</td>
                    <td className="px-2 py-2 text-right">
                      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remover ${p?.name}`} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
                        <Trash2 />
                      </Button>
                    </td>
                  </tr>
                );
              })}
              <tr>
                <td colSpan={5} className="px-5 py-3">
                  <ProductPicker key={pickerKey} id="add-product" name="_add" products={products} onChange={addProduct} />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex flex-col gap-3 border-t border-border bg-surface-2/40 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-[13px] text-ink-2">
          Total <span className="num ml-1 text-[16px] font-semibold text-ink">{money(total)}</span>
          {needsApproval && <span className="ml-3 text-[12px] text-muted-foreground">Será enviado para aprovação do gerente.</span>}
        </div>
        <Button onClick={submit} disabled={pending}>
          {pending ? "Criando…" : "Criar pedido"}
        </Button>
      </div>
    </div>
  );
}
