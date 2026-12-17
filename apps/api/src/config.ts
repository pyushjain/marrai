import { z } from "zod";

const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z
    .enum(["trace", "debug", "info", "warn", "error", "fatal", "silent"])
    .optional(),
  LOG_FORMAT: z.enum(["pretty", "json"]).optional(),
  FRONTEND_ORIGINS: z
    .string()
    .default("http://localhost:3000")
    .transform((s) => s.split(",").map((v) => new URL(v.trim()).origin)),
  DATABASE_URL: z.url().optional(),
  CLERK_SECRET_KEY: z.string().optional(),
  CLERK_ISSUER: z.url().optional(),
  CLERK_JWT_KEY: z.string().optional(),
  CLERK_AUDIENCE: z.string().optional(),
  GROQ_API_KEY: z.string().optional(),
  GROQ_MODEL: z.string().optional(),
  HINDSIGHT_API_URL: z.url().optional(),
  HINDSIGHT_API_KEY: z.string().optional(),
  HINDSIGHT_BANK_PREFIX: z
    .string()
    .regex(/^[a-z0-9-]{1,32}$/)
    .default("marrai"),
  FIRECRAWL_API_KEY: z.string().optional(),
  BRIGHTDATA_API_TOKEN: z.string().optional(),
  BRIGHTDATA_MONTHLY_CAPTURE_LIMIT: z.coerce
    .number()
    .int()
    .min(0)
    .max(5000)
    .default(4500),
  PUBLIC_WORKSPACE_ORG_ID: z
    .string()
    .regex(/^org_[A-Za-z0-9]+$/)
    .optional(),
  PUBLIC_WORKSPACE_ALLOW_EXPENSIVE_WRITES: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  DEMO_MODE: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  DEMO_ORG_ID: z
    .string()
    .regex(/^org_[A-Za-z0-9]+$/)
    .optional(),
});
export const config = schema.parse(
  Object.fromEntries(Object.entries(process.env).filter(([, v]) => !!v)),
);
