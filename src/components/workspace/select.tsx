"use client";

import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { Select } from "radix-ui";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

type Option = { value: string; label: string };

export function DashboardSelect({
  label,
  options,
  value,
  defaultValue,
  onValueChange,
  name,
  icon,
  className,
}: {
  label: string;
  options: readonly Option[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  name?: string;
  icon?: ReactNode;
  className?: string;
}) {
  const [localValue, setLocalValue] = useState(
    defaultValue ?? options[0]?.value,
  );
  const currentValue = value ?? localValue;
  const currentLabel = options.find(
    (option) => option.value === currentValue,
  )?.label;

  return (
    <Select.Root
      name={name}
      value={currentValue}
      disabled={options.length === 0}
      onValueChange={(next) => {
        if (value === undefined) setLocalValue(next);
        onValueChange?.(next);
      }}
    >
      <Select.Trigger
        aria-label={label}
        data-slot="dashboard-select-trigger"
        className={cn(
          "group inline-flex h-10 min-w-0 max-w-full items-center gap-2 rounded-md border border-border bg-card px-3 text-left text-small font-medium text-card-foreground shadow-xs motion-safe:transition-colors sm:h-9",
          "hover:bg-muted data-[state=open]:border-ring/50 data-[state=open]:bg-accent/45 disabled:opacity-50",
          className,
        )}
      >
        {icon && (
          <span
            aria-hidden="true"
            className="flex shrink-0 text-muted-foreground [&_svg]:size-4"
          >
            {icon}
          </span>
        )}
        <span className="min-w-0 flex-1 truncate">
          <Select.Value placeholder={currentLabel ?? label}>
            {currentLabel ?? label}
          </Select.Value>
        </span>
        <Select.Icon asChild>
          <ChevronDown
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground motion-safe:transition-transform group-data-[state=open]:rotate-180"
          />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content
          aria-label={label}
          position="popper"
          sideOffset={6}
          collisionPadding={12}
          className="dashboard-select-content z-50 flex max-h-[min(19rem,var(--radix-select-content-available-height))] w-max min-w-[min(var(--radix-select-trigger-width),var(--radix-select-content-available-width))] max-w-[min(24rem,var(--radix-select-content-available-width))] flex-col overflow-hidden rounded-lg border border-border bg-popover text-small text-popover-foreground shadow-lg"
        >
          <Select.ScrollUpButton className="flex h-6 shrink-0 items-center justify-center text-muted-foreground">
            <ChevronUp className="size-4" aria-hidden="true" />
          </Select.ScrollUpButton>
          <Select.Viewport className="min-h-0 p-1">
            {options.map((option) => (
              <Select.Item
                key={option.value}
                value={option.value}
                className="relative flex min-h-10 cursor-default items-center rounded-sm py-1.5 pr-8 pl-2.5 outline-none [overflow-wrap:anywhere] data-highlighted:bg-muted data-[state=checked]:bg-accent/55 data-[state=checked]:font-medium data-highlighted:data-[state=checked]:bg-accent sm:min-h-8"
              >
                <Select.ItemText>{option.label}</Select.ItemText>
                <Select.ItemIndicator className="absolute right-2.5 text-ring">
                  <Check className="size-4" aria-hidden="true" />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
          <Select.ScrollDownButton className="flex h-6 shrink-0 items-center justify-center text-muted-foreground">
            <ChevronDown className="size-4" aria-hidden="true" />
          </Select.ScrollDownButton>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
