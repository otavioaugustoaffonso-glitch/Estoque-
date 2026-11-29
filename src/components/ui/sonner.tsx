"use client";
import { Toaster as Sonner } from "sonner";

export function Toaster() {
  return (
    <Sonner
      position="top-center"
      toastOptions={{
        classNames: {
          toast: "!rounded-md !border !border-border !bg-surface !text-ink !shadow-pop !text-[13px] !font-sans",
          description: "!text-muted-foreground",
          success: "[&_[data-icon]]:!text-normal",
          error: "[&_[data-icon]]:!text-critical",
        },
      }}
    />
  );
}
