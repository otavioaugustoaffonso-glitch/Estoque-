import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Carregando">
      <Skeleton className="mb-2 h-6 w-48" />
      <Skeleton className="mb-8 h-4 w-80" />
      <Skeleton className="mb-6 h-20 w-full" />
      <Skeleton className="h-72 w-full" />
    </div>
  );
}
