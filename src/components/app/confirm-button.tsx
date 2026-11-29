"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import type { ActionResult } from "@/lib/form-state";
import { cn } from "@/lib/utils";

/** Botão com confirmação. Toda ação destrutiva ou irreversível usa este componente. */
export function ConfirmButton({
  action,
  title,
  description,
  confirmLabel = "Confirmar",
  destructive,
  children,
  variant = "outline",
  size = "sm",
  className,
}: {
  action: () => Promise<ActionResult>;
  title: string;
  description: React.ReactNode;
  confirmLabel?: string;
  destructive?: boolean;
  children: React.ReactNode;
  variant?: React.ComponentProps<typeof Button>["variant"];
  size?: React.ComponentProps<typeof Button>["size"];
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [pending, start] = React.useTransition();
  const router = useRouter();

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button variant={variant} size={size} className={className}>
          {children}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription asChild>
          <div>{description}</div>
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
          <button
            type="button"
            disabled={pending}
            className={cn(buttonVariants({ variant: destructive ? "destructive" : "default" }))}
            onClick={() =>
              start(async () => {
                const r = await action();
                if (r.ok) {
                  toast.success(r.message ?? "Feito.");
                  setOpen(false);
                  router.refresh();
                } else {
                  toast.error(r.error);
                }
              })
            }
          >
            {pending ? "Aguarde…" : confirmLabel}
          </button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
