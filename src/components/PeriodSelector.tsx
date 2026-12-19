"use client";

import { Calendar, Loader2 } from "lucide-react";
import { useKasvyn } from "./KasvynProvider";
import { PERIOD_KEYS, PERIOD_LABELS, type PeriodKey } from "@/lib/types";

export function PeriodSelector({ id = "global-period" }: { id?: string }) {
  const { state, periodSaving, setSelectedPeriod } = useKasvyn();
  const current = state?.settings.selectedPeriod ?? "all-time";

  return (
    <div className="inline-flex items-center gap-2">
      <label htmlFor={id} className="sr-only">
        Date period
      </label>
      <div className="relative flex items-center">
        <Calendar
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#6558D3]"
        />
        <select
          id={id}
          aria-label="Date period"
          value={current}
          disabled={periodSaving}
          onChange={(e) => setSelectedPeriod(e.target.value as PeriodKey)}
          className="min-h-[44px] cursor-pointer appearance-none rounded-[12px] border border-[#D8DCE8] bg-white pl-10 pr-9 text-sm font-semibold text-[#111827] shadow-sm transition hover:border-[#6558D3] focus:border-[#6558D3] focus:outline-none focus:ring-2 focus:ring-[#6558D3]/20 disabled:opacity-60"
        >
          {PERIOD_KEYS.map((key) => (
            <option key={key} value={key}>
              {PERIOD_LABELS[key]}
            </option>
          ))}
        </select>
        {periodSaving && (
          <Loader2
            aria-label="Saving period"
            className="pointer-events-none absolute right-3 h-4 w-4 animate-spin text-[#6558D3]"
          />
        )}
      </div>
    </div>
  );
}
