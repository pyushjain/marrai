import type { HTMLAttributes, ReactNode } from "react";

export function Card({
  children,
  className = "",
  ...rest
}: { children: ReactNode } & HTMLAttributes<HTMLElement>) {
  return (
    <section className={`analytics-card ${className}`.trim()} {...rest}>
      {children}
    </section>
  );
}

export function CardHead({
  title,
  description,
  aside,
}: {
  title: ReactNode;
  description?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="analytics-card-head">
      <div>
        <h3>{title}</h3>
        {description && <p>{description}</p>}
      </div>
      {aside}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="analytics-empty">
      <span className="grid size-11 place-items-center rounded-xl border bg-white text-muted-foreground">
        {icon}
      </span>
      <h3>{title}</h3>
      <p>{children}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function StatusPill({ status }: { status: string }) {
  return (
    <span
      className={`response-status ${status}`}
      aria-label={`Status: ${status.replaceAll("_", " ")}`}
    >
      {status.replaceAll("_", " ")}
    </span>
  );
}

export function StatStrip({
  items,
}: {
  items: {
    label: string;
    value: ReactNode;
    hint?: ReactNode;
    icon?: ReactNode;
  }[];
}) {
  return (
    <section className="analytics-summary" aria-label="Summary metrics">
      {items.map((item) => (
        <div className="analytics-stat" key={item.label}>
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {item.icon}
            {item.label}
          </span>
          <div className="my-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <strong>{item.value}</strong>
          </div>
          {item.hint && (
            <p className="text-[11px] text-muted-foreground">{item.hint}</p>
          )}
        </div>
      ))}
    </section>
  );
}
