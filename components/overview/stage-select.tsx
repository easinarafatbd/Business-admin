"use client";

import { useState, useTransition } from "react";
import { setLeadStatus } from "@/app/actions/leads";
import { DEMO_STAGES } from "@/lib/demos";
import type { LeadStatus } from "@/lib/constants";
import { cn } from "@/lib/utils";

export function StageSelect({ leadId, status, name }: { leadId: number; status: LeadStatus; name: string }) {
  const [value, setValue] = useState(status);
  const [pending, start] = useTransition();
  return (
    <select
      aria-label={`Stage for ${name}`}
      value={value}
      disabled={pending}
      onChange={(e) => {
        const next = e.target.value as LeadStatus;
        setValue(next);
        start(() => setLeadStatus(leadId, next));
      }}
      className={cn("h-9 rounded-xl border border-line-strong bg-ink-alt px-3 text-sm outline-none focus:border-accent", pending && "opacity-60")}
    >
      {DEMO_STAGES.map((s) => <option key={s.status} value={s.status}>{s.label}</option>)}
      {!DEMO_STAGES.some((s) => s.status === value) && <option value={value}>{value}</option>}
    </select>
  );
}
