"use client";
// A Metrics Section with layout "tabs": one Metric at a time, picked from a tab list
// (WAI-ARIA tabs pattern with automatic activation). The server renders the first tab selected,
// so the page reads the same before this hydrates.
import { useRef, useState, type KeyboardEvent } from "react";
import type { Metric } from "@/content/types";

const NEXT_KEYS: Record<string, (index: number, count: number) => number> = {
  ArrowDown: (i, n) => (i + 1) % n,
  ArrowRight: (i, n) => (i + 1) % n,
  ArrowUp: (i, n) => (i - 1 + n) % n,
  ArrowLeft: (i, n) => (i - 1 + n) % n,
  Home: () => 0,
  End: (_, n) => n - 1,
};

export function MetricTabs({ metrics, sectionId, labelledBy }: { metrics: Metric[]; sectionId: string; labelledBy: string | undefined }) {
  const [selected, setSelected] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const tabId = (i: number) => `${sectionId}-tab-${i}`;
  const panelId = (i: number) => `${sectionId}-panel-${i}`;

  const onKeyDown = (event: KeyboardEvent) => {
    const next = NEXT_KEYS[event.key]?.(selected, metrics.length);
    if (next === undefined) return;
    event.preventDefault();
    setSelected(next);
    tabs.current[next]?.focus();
  };

  return (
    <div className="grid border-2 border-ink sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div role="tablist" aria-orientation="vertical" aria-labelledby={labelledBy} onKeyDown={onKeyDown} className="flex flex-col border-b-2 border-ink sm:border-b-0 sm:border-r-2">
        {metrics.map((metric, i) => (
          <button
            key={metric.id}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={tabId(i)}
            aria-selected={i === selected}
            aria-controls={panelId(i)}
            tabIndex={i === selected ? 0 : -1}
            onClick={() => setSelected(i)}
            className={`min-h-11 px-5 py-3 text-left font-mono text-sm font-medium uppercase tracking-[0.1em] ${i === selected ? "bg-ink text-paper" : "text-ink hover:bg-stone"}`}
          >
            {metric.label}
          </button>
        ))}
      </div>
      {metrics.map((metric, i) => (
        <div key={metric.id} role="tabpanel" id={panelId(i)} aria-labelledby={tabId(i)} hidden={i !== selected} tabIndex={0} className="p-6 sm:p-10">
          <p className="font-display text-5xl font-bold tracking-tight text-accent sm:text-6xl">{metric.value}</p>
          {metric.context && <p className="mt-4 text-base text-muted">{metric.context}</p>}
        </div>
      ))}
    </div>
  );
}
