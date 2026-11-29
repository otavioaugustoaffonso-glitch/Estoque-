export type FormState =
  | {
      error?: string;
      ok?: string;
      fieldErrors?: Record<string, string>;
      values?: Record<string, string>;
      redirectTo?: string;
      at?: number;
    }
  | undefined;

export type ActionResult = { ok: true; message?: string; data?: unknown } | { ok: false; error: string };

/** Primeiro erro por campo de um ZodError (para exibir ao lado do campo). */
export function fieldErrorsFrom(issues: { path: PropertyKey[]; message: string }[]) {
  const out: Record<string, string> = {};
  for (const i of issues) {
    const k = String(i.path[0] ?? "");
    if (k && !out[k]) out[k] = i.message;
  }
  return out;
}
