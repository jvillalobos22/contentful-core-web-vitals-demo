import type { Metric } from "@/content/types";

export function MetricList({ metrics }: { metrics: Metric[] }) {
  return (
    <dl className="grid border-l-2 border-t-2 border-ink sm:grid-cols-2 lg:grid-cols-3">
      {metrics.map((metric) => (
        <div key={metric.id} className="flex flex-col border-b-2 border-r-2 border-ink p-6">
          <dt className="label order-2 mt-2">{metric.label}</dt>
          <dd className="order-1 font-display text-4xl font-bold tracking-tight text-accent sm:text-5xl">{metric.value}</dd>
          {metric.context && <dd className="order-3 mt-1 text-base text-muted">{metric.context}</dd>}
        </div>
      ))}
    </dl>
  );
}
