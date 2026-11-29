import Link from "next/link";
import { Logo } from "@/components/app/logo";

export default function StandaloneLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-14 max-w-3xl items-center px-6">
          <Link href="/" aria-label="Início">
            <Logo />
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-6 py-10">{children}</main>
    </div>
  );
}
