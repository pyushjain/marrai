"use client";

import { useActionState, useState } from "react";
import { ArrowRight } from "lucide-react";

import { createProject } from "@/app/(product)/onboarding/actions";
import { Button } from "@/components/ui/button";
import { competitorFields, type ProjectField } from "@/lib/project";

function DomainInput({
  name,
  label,
  placeholder,
  error,
}: {
  name: ProjectField;
  label: string;
  placeholder: string;
  error?: string;
}) {
  const [value, setValue] = useState("");

  return (
    <div className="grid gap-2">
      <label htmlFor={name} className="text-small font-medium text-foreground">
        {label}
      </label>
      <input
        id={name}
        name={name}
        type="text"
        inputMode="url"
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        maxLength={2048}
        required={name === "domain"}
        placeholder={placeholder}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${name}-error` : undefined}
        className="h-11 w-full rounded-lg border border-input bg-background px-3 text-base text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 aria-invalid:border-destructive sm:text-body"
      />
      {error && (
        <p id={`${name}-error`} role="alert" className="text-small text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function ProjectForm() {
  const [state, action, pending] = useActionState(createProject, {});

  return (
    <form action={action} className="mt-6 grid gap-6">
      <fieldset disabled={pending} className="grid gap-6">
        <DomainInput
          name="domain"
          label="Website domain"
          placeholder="example.com"
          error={state.errors?.domain}
        />

        <div className="grid gap-4 border-t border-border pt-5">
          <p className="text-small text-muted-foreground">
            Add up to three competitor domains. All are optional.
          </p>
          {competitorFields.map((name, index) => (
            <DomainInput
              key={name}
              name={name}
              label={`Competitor ${index + 1}`}
              placeholder={`competitor${index + 1}.com`}
              error={state.errors?.[name]}
            />
          ))}
        </div>

        <Button type="submit" className="h-11 w-full sm:w-fit">
          {pending ? "Creating project…" : "Create project"}
          {!pending && <ArrowRight aria-hidden="true" />}
        </Button>
      </fieldset>

      {state.error && (
        <p role="alert" className="text-small text-destructive">
          {state.error}
        </p>
      )}
    </form>
  );
}
