import { z } from 'zod';

export const orgId = z.string().regex(/^org_[A-Za-z0-9]{1,100}$/);
export const domain = z.hostname().max(253).refine(v => v.includes('.') && !/^\d+\.\d+\.\d+\.\d+$/.test(v));
export const bootstrap = z.strictObject({ domain, competitors: z.array(domain).max(3) });
export const origin = z.enum(['live','imported','synthetic']);
export const category = z.enum(['business_context','constraint','experiment_outcome','decision','user_feedback','competitor_event','learned_insight']);
export const question = z.string().trim().min(3).max(1000);
export const errorEnvelope = z.object({error:z.object({code:z.string(),message:z.string()})});
export type Origin = z.infer<typeof origin>;
export type Category = z.infer<typeof category>;
