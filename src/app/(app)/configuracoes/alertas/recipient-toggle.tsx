"use client";
import * as React from "react";
import { toast } from "sonner";
import { toggleAlertRecipientAction } from "@/app/actions/settings";

export function RecipientToggle({ userId, level, channel, checked, label, disabled, hint }: { userId: string; level: string; channel: string; checked: boolean; label: string; disabled?: boolean; hint?: string }) {
  const [value, setValue] = React.useOptimistic(checked);
  const [, start] = React.useTransition();
  return (
    <label className={`flex items-center gap-1.5 text-[12.5px] ${disabled ? "text-faint" : "text-ink-2"}`} title={hint}>
      <input
        type="checkbox"
        className="size-4 accent-[var(--lt-brand)]"
        checked={value}
        disabled={disabled}
        onChange={(e) => {
          const next = e.target.checked;
          start(async () => {
            setValue(next);
            const r = await toggleAlertRecipientAction(userId, level, channel, next);
            if (!r.ok) toast.error(r.error);
          });
        }}
      />
      {label}
    </label>
  );
}
