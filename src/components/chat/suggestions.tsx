"use client";

import {
  ActivityIcon,
  ClipboardListIcon,
  SearchCheckIcon,
  ShieldCheckIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

/**
 * Multi-step questions that use several of Rox's tools together (plan or queue, parallel app
 * questions, runs and the repository). Clicking one fills the box; the person edits and sends.
 */
export const SUGGESTIONS: { label: string; icon: ReactNode; text: string }[] = [
  {
    label: "Morning on-call digest",
    icon: <ClipboardListIcon aria-hidden="true" />,
    text: "Give me a morning handoff: (1) any runs still live or failed in the last 24h, (2) open PRs Rox created or merged today, (3) unresolved Sentry spikes since yesterday, and (4) any triggers that are turned on in settings but can't actually fire.",
  },
  {
    label: "Pipeline failure forensics",
    icon: <SearchCheckIcon aria-hidden="true" />,
    text: "Run #X gave up on fixing PR #19. Read its steps, check the current GitHub checks on PR #19, and tell me why Rox stopped and what manual step I should take.",
  },
  {
    label: "Cross-stack outage correlation",
    icon: <ActivityIcon aria-hidden="true" />,
    text: "Something started failing 15 minutes ago. Check Sentry, Better Stack, and Rox's recent runs to tell me whether this is a code bug or an external dependency, and whether Rox already opened a fix PR.",
  },
  {
    label: "Pre-release risk audit",
    icon: <ShieldCheckIcon aria-hidden="true" />,
    text: "Before I merge main to prod, check default branch CI status, any unmerged Rox PRs, Vercel's latest preview/prod runtime errors, and Better Stack monitor uptime over the last 7 days.",
  },
];

/** One row of chips above the message box. Scrolls sideways on narrow screens. */
export function Suggestions({
  onPick,
  disabled,
}: {
  onPick: (text: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="-mx-1 mb-2 flex gap-2 overflow-x-auto px-1 pb-1 [mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {SUGGESTIONS.map((s) => (
        <Button
          key={s.label}
          type="button"
          variant="outline"
          disabled={disabled}
          title={s.text}
          onClick={() => onPick(s.text)}
          className="h-8 shrink-0 rounded-full border-ink/20 bg-white px-3 text-[13px] font-medium text-ink shadow-xs hover:border-ink/35 hover:bg-paper"
        >
          {s.icon}
          {s.label}
        </Button>
      ))}
    </div>
  );
}
