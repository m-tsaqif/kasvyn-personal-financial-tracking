import { Suspense } from "react";
import { TransactionsView } from "@/components/pages/TransactionsView";

export default function TransactionsPage() {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-[16px] bg-white" />}>
      <TransactionsView />
    </Suspense>
  );
}
