"use client";
import {useAuth} from '@clerk/nextjs';
import {useCallback,useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import type {Entry,Project,Experiment,StrategyResult} from '@marrai/contracts';
import {apiClient} from './client';
import {Strategy,Memory,Experiments,ProfileForm,small,type MemoryView} from './learning';
import {Button} from '@/components/ui/button';

export function Workspace({org,domain}:{org:string;domain:string}){const {getToken,isLoaded}=useAuth();const api=useMemo(()=>apiClient(getToken),[getToken]);const root=`/v1/projects/${org}`;
  const [p,setP]=useState<Project>(),[runs,setRuns]=useState<Entry<StrategyResult>[]>([]),[experiments,setExperiments]=useState<Entry<Experiment>[]>([]),[memory,setMemory]=useState<MemoryView>(),[tab,setTab]=useState('Strategist'),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const load=useCallback(async()=>{const [project,r,e,m]=await Promise.all([api<Project>(root),api<Entry<StrategyResult>[]>(root+'/strategist/runs'),api<Entry<Experiment>[]>(root+'/experiments'),api<MemoryView>(root+'/memory')]);setP(project);setRuns(r);setExperiments(e);setMemory(m);},[api,root]);
  useEffect(()=>{if(!isLoaded)return;let active=true;api('/v1/projects','POST',{organizationId:org}).then(()=>{if(active)return load();}).catch(e=>active&&setError(e.message));return()=>{active=false;};},[api,org,isLoaded,load]);
  const pending=runs.some(r=>['queued','running'].includes(r.status))||memory?.events.some(e=>['queued','running'].includes(e.status));
  useEffect(()=>{if(!pending)return;const timer=setInterval(()=>load().catch(e=>setError(e.message)),2500);return()=>clearInterval(timer);},[load,pending]);
  const act=async(path:string,payload:unknown,method='POST')=>{setBusy(true);setError('');try{await api(root+path,method,payload);if(path==='/experiments')setTab('Experiments');await load();}catch(e){setError(e instanceof Error?e.message:'Request failed');}finally{setBusy(false);}};
  return <div className="mx-auto max-w-6xl space-y-5 px-5 py-10 sm:px-8"><Link className={small} href="/onboarding">← Projects</Link><header><p className="text-sm text-primary">Search intelligence workspace</p><h1 className="text-3xl font-semibold">{p?.profile.brand||domain}</h1>{p?.demo&&<strong className="text-amber-400">Synthetic demonstration workspace</strong>}</header>{error&&<div role="alert" className="rounded-md border border-destructive p-3">{error} <Button variant="outline" onClick={()=>location.reload()}>Reconnect</Button></div>}{!p&&!error&&<p role="status">Opening authorized workspace…</p>}{p&&<><nav aria-label="Workspace screens" className="flex flex-wrap gap-2">{['Strategist','Experiments','Memory'].map(t=><Button key={t} variant={tab===t?'default':'outline'} onClick={()=>setTab(t)}>{t}</Button>)}</nav><h2 className="text-2xl font-semibold">{tab}</h2><fieldset disabled={busy} className="min-w-0 space-y-4">{busy&&<p role="status">Submitting request…</p>}{tab==='Strategist'&&<><ProfileForm p={p} act={act}/><Strategy runs={runs} act={act}/></>}{tab==='Experiments'&&<Experiments rows={experiments} demo={p.demo} act={act}/ >}{tab==='Memory'&&memory&&<Memory data={memory} act={act}/>}</fieldset></>}</div>;
}
