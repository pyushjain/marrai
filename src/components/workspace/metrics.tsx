import { useId } from "react";
import type { LucideIcon } from "lucide-react";

export const signalColors = [
  "#00a47a",
  "#6483ed",
  "#f09a53",
  "#9773de",
] as const;

export const percent = (n: number | null | undefined) =>
  n == null
    ? "—"
    : new Intl.NumberFormat("en-US", {
        style: "percent",
        maximumFractionDigits: 1,
      }).format(n);

export function Metric({
  label,
  icon: Icon,
  value,
  values,
  color,
  hint,
  format = percent,
}: {
  label: string;
  icon: LucideIcon;
  value: number | null;
  values: (number | null)[];
  color: string;
  hint: string;
  format?: (value: number | null) => string;
}) {
  const gradient = useId();
  const list = values.map((v) => v ?? 0);
  const min = Math.min(...list),
    max = Math.max(...list);
  const line = list
    .map(
      (v, i) =>
        `${(i * 84) / Math.max(1, list.length - 1)},${max === min ? 18 : 32 - ((v - min) * 27) / (max - min)}`,
    )
    .join(" ");
  return (
    <div className="metric panel">
      <div className="flex items-center gap-2 text-xs font-medium text-[#555f6a] sm:text-[13px]">
        <Icon size={15} />
        {label}
      </div>
      <div className="my-2.5 flex items-center justify-between gap-2">
        <b>{format(value)}</b>
        {values.length > 1 && !values.includes(null) && (
          <svg
            aria-hidden
            className="min-w-0 max-w-[40%]"
            width="86"
            height="36"
            viewBox="-1 0 86 36"
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id={gradient} x2="0" y2="1">
                <stop stopColor={color} stopOpacity=".18" />
                <stop offset="100%" stopColor={color} stopOpacity="0" />
              </linearGradient>
            </defs>
            <polygon points={`0,36 ${line} 84,36`} fill={`url(#${gradient})`} />
            <polyline
              points={line}
              fill="none"
              stroke={color}
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        )}
      </div>
      <p className="text-[11px] text-muted-foreground sm:text-xs">{hint}</p>
    </div>
  );
}
