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
export const profile = z.strictObject({brand:z.string().trim().min(1).max(100),industry:z.string().max(160),audience:z.string().max(500),goals:z.string().max(500),constraints:z.string().max(800),keywords:z.array(z.string().trim().min(1).max(120)).max(30)});
export type Profile=z.infer<typeof profile>;
export interface Project {id:string;org_id:string;domain:string;competitors:string[];profile:Partial<Profile>;demo:boolean}
export interface Entry<B=Record<string,unknown>> {id:string;project_id:string;kind:string;title:string;body:B;status:string;origin:Origin;provider:string;observed_at:string;created_at:string}
