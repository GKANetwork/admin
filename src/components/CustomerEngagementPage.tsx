import {apiErrorMessage} from '../apiErrors';
import React,{useEffect,useState} from 'react';
import {useEventAccess} from '../AuthGate';

type Offering={id?:string;version?:number;title:string;kind:'CONFERENCE'|'COURSE';vertical:string;description?:string;
 startsAt:string;endsAt?:string|null;tags:string[];sourceSystem:string;sourceOfferingId:string;destinationUrl:string;published:boolean};
type SourceOffering={id:string;sourceSystem:string;sourceOfferingId:string;title:string;kind:'CONFERENCE'|'COURSE';vertical:string;active:boolean;startsAt?:string|null;endsAt?:string|null};
type History={id:string;userId?:string;customerName?:string;email?:string;mobile?:string;offeringTitle?:string;sourceSystem:string;sourceOfferingId:string;
 status:string;matchStatus:string;updatedAt?:string};
type Job={id:string;status:string;attempts:number;lastError?:string;lastCompletedAt?:string;nextAttemptAt?:string};
type Page<T>={content:T[];totalElements:number;page:number;size:number};
const base='/api/v1/events/customer-engagement';
async function request<T>(path:string,method='GET',body?:unknown):Promise<T>{
 const r=await fetch(base+path,{method,credentials:'same-origin',headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
 if(r.status===204)return undefined as T;
 const data=await r.json().catch(()=>({}));if(!r.ok)throw new Error(apiErrorMessage(data,r.status));return data;
}
const button='rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold disabled:opacity-50';
const field='w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
function localDate(value:string){if(!value)return '';const d=new Date(value);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
const fresh=():Offering=>({title:'',kind:'CONFERENCE',vertical:'CONFERENCE',startsAt:new Date(Date.now()+86400000).toISOString(),tags:[],sourceSystem:'legacy-conference',sourceOfferingId:'',destinationUrl:'',published:false});

export default function CustomerEngagementPage(){
 const {can}=useEventAccess(),read=can('engagement.read'),write=can('engagement.write'),importAllowed=can('engagement.import');
 const [tab,setTab]=useState<'catalog'|'engagements'|'imports'>('catalog'),[page,setPage]=useState(0),[total,setTotal]=useState(0),[refresh,setRefresh]=useState(0);
 const [catalog,setCatalog]=useState<Offering[]>([]),[history,setHistory]=useState<History[]>([]),[jobs,setJobs]=useState<Job[]>([]);
 const [enabled,setEnabled]=useState<boolean|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false);
 const [edit,setEdit]=useState<Offering|null>(null),[tags,setTags]=useState(''),[userId,setUserId]=useState(''),[filterUser,setFilterUser]=useState(''),[reviewOnly,setReviewOnly]=useState(false);
 const [syncUser,setSyncUser]=useState('');
 const [sourceOfferings,setSourceOfferings]=useState<SourceOffering[]>([]),[sourceError,setSourceError]=useState('');
 useEffect(()=>{if(!read)return;let active=true;request<SourceOffering[]>('/source-offerings').then(rows=>{if(active){setSourceOfferings(rows);setSourceError('');}}).catch(e=>{if(active)setSourceError(e.message);});return()=>{active=false;};},[read,refresh]);
 const syncSources=async()=>{setBusy(true);setSourceError('');try{const result=await request<{count:number}>('/source-offerings/sync','POST');setNotice(`Synced ${result.count} source offerings. Customer import settings are unchanged.`);setRefresh(v=>v+1);}catch(e){setSourceError((e as Error).message);}finally{setBusy(false);}};
 const selectSource=(id:string)=>{const offering=sourceOfferings.find(o=>o.id===id);if(!offering)return;setEdit(current=>current?{...current,sourceSystem:offering.sourceSystem,sourceOfferingId:offering.sourceOfferingId,title:offering.title,kind:offering.kind,vertical:offering.vertical,startsAt:offering.startsAt||current.startsAt,endsAt:offering.endsAt||null}:null);};
 useEffect(()=>{if(!read)return;let active=true;setLoading(true);setError('');if(tab==='imports')setEnabled(null);
  const params=new URLSearchParams({page:String(page),size:'20'});if(tab==='engagements'){if(filterUser)params.set('userId',filterUser);if(reviewOnly)params.set('matchStatus','NEEDS_REVIEW');}
  request<any>('/'+tab+'?'+params).then(data=>{if(!active)return;const result=tab==='imports'?data.jobs:data;
   setTotal(result.totalElements);if(tab==='catalog')setCatalog(result.content);if(tab==='engagements')setHistory(result.content);if(tab==='imports'){setJobs(result.content);setEnabled(data.enabled);}
  }).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};
 },[read,tab,page,filterUser,reviewOnly,refresh]);
 const change=<K extends keyof Offering>(key:K,value:Offering[K])=>setEdit(old=>old?{...old,[key]:value}:null);
 const save=async(e:React.FormEvent)=>{e.preventDefault();if(!edit)return;setBusy(true);setError('');try{
  await request('/catalog'+(edit.id?'/'+edit.id:''),edit.id?'PUT':'POST',{...edit,tags:[...new Set(tags.split(',').map(v=>v.trim().toLowerCase()).filter(Boolean))]});
  setEdit(null);setNotice('Catalog entry saved.');setRefresh(v=>v+1);
 }catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 const remove=async(value:Offering)=>{if(!window.confirm('Delete this recommendation catalog entry?'))return;setBusy(true);setError('');try{
  await request('/catalog/'+value.id+'?version='+value.version,'DELETE');setRefresh(v=>v+1);setNotice('Catalog entry deleted.');
 }catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 const queue=async(id:string)=>{setBusy(true);setError('');try{await request('/imports/request','POST',{userId:id});setNotice('Customer sync queued. External data is loaded in the background.');setRefresh(v=>v+1);}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 if(!read)return <p className="p-6">You do not have permission to view customer engagement.</p>;
 return <section className="space-y-5 p-6">
  <header><h1 className="text-2xl font-bold text-slate-900">Customer Engagement</h1><p className="mt-1 text-sm text-slate-600">Manage upcoming GHA offerings and inspect customer history used for recommendations.</p></header>
  <div className="flex flex-wrap gap-2">{(['catalog','engagements','imports'] as const).map(t=><button key={t} className={button+(tab===t?' bg-blue-50 text-blue-700':'')} onClick={()=>{setTab(t);setPage(0);setEdit(null);setNotice('');}}>{t==='catalog'?'Recommendation catalog':t==='engagements'?'Customer history':'Import jobs'}</button>)}<button className={button} onClick={()=>setRefresh(v=>v+1)}>Refresh</button></div>
  {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}{notice&&<p role="status" className="rounded-lg bg-green-50 p-3 text-green-800">{notice}</p>}
  {tab==='catalog'&&<>
   <p className="text-sm text-slate-600">{sourceOfferings.length} source offerings available. Offering sync runs independently of customer history imports.</p>
   {sourceError&&<p role="alert" className="text-sm text-red-700">Offering sync: {sourceError}</p>}
   {write&&<button className={button} disabled={busy} onClick={syncSources}>Sync source offerings</button>}
   {write&&!edit&&<button className={button} onClick={()=>{setEdit(fresh());setTags('');}}>Add offering</button>}
   {edit&&write&&<form onSubmit={save} className="grid gap-4 rounded-xl border bg-white p-5 md:grid-cols-2">
    <h2 className="text-lg font-semibold md:col-span-2">{edit.id?'Edit offering':'New offering'}</h2>
    <label>Title<input className={field} required maxLength={200} value={edit.title} onChange={e=>change('title',e.target.value)}/></label>
    <label>Kind<select className={field} value={edit.kind} onChange={e=>change('kind',e.target.value as Offering['kind'])}><option>CONFERENCE</option><option>COURSE</option></select></label>
    <label>Vertical<input className={field} required maxLength={60} placeholder="GHASTEP, GMED, CONFERENCE" value={edit.vertical} onChange={e=>change('vertical',e.target.value)}/></label>
    <label>Tags (comma separated)<input className={field} value={tags} onChange={e=>setTags(e.target.value)}/></label>
    <label>Starts at (local time)<input className={field} type="datetime-local" required value={localDate(edit.startsAt)} onChange={e=>change('startsAt',e.target.value?new Date(e.target.value).toISOString():'')}/></label>
    <label>Ends at (optional)<input className={field} type="datetime-local" value={localDate(edit.endsAt||'')} onChange={e=>change('endsAt',e.target.value?new Date(e.target.value).toISOString():null)}/></label>
    {edit.kind==='CONFERENCE'&&edit.sourceSystem==='legacy-conference'?<label className="md:col-span-2">Conference<select className={field} required value={edit.sourceOfferingId?'legacy-conference:'+edit.sourceOfferingId:''} onChange={e=>selectSource(e.target.value)}><option value="">Select a source conference</option>{edit.sourceOfferingId&&!sourceOfferings.some(o=>o.sourceSystem===edit.sourceSystem&&o.sourceOfferingId===edit.sourceOfferingId)&&<option value={'legacy-conference:'+edit.sourceOfferingId}>Current reference: {edit.sourceOfferingId} (not in synced list)</option>}{sourceOfferings.filter(o=>o.kind==='CONFERENCE').map(o=><option key={o.id} value={o.id}>{o.title}{o.active?'':' (inactive)'}</option>)}</select><span className="mt-1 block text-sm text-slate-500">Conference details are filled from the source. Add a destination page and publish when ready.</span></label>:<><label>Source system<input className={field} required maxLength={100} value={edit.sourceSystem} onChange={e=>change('sourceSystem',e.target.value)}/></label><label>Source offering ID<input className={field} required maxLength={200} value={edit.sourceOfferingId} onChange={e=>change('sourceOfferingId',e.target.value)}/></label></>}
    <label className="md:col-span-2">Destination URL<input aria-describedby="destination-url-help" placeholder="https://conference.example.com/register" className={field} type="url" required pattern="https?://.*" maxLength={2048} value={edit.destinationUrl} onChange={e=>change('destinationUrl',e.target.value)}/><span id="destination-url-help" className="mt-1 block text-sm text-slate-500">The conference or course page users open when tapping a recommendation or notification. Enter a user-facing page URL, not an API endpoint.</span></label>
    <label className="md:col-span-2">Description<textarea className={field} maxLength={4000} value={edit.description||''} onChange={e=>change('description',e.target.value)}/></label>
    <label className="flex gap-2"><input type="checkbox" checked={edit.published} onChange={e=>change('published',e.target.checked)}/>Available for recommendations</label>
    <div className="flex gap-2 md:col-span-2"><button className={button} disabled={busy}>Save</button><button type="button" className={button} disabled={busy} onClick={()=>setEdit(null)}>Cancel</button></div>
   </form>}
   <div className="space-y-3">{catalog.map(c=><article key={c.id} className="rounded-xl border bg-white p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">{c.title}</h3><p className="text-sm text-slate-600">{c.kind} · {c.vertical} · {new Date(c.startsAt).toLocaleString()} · {c.published?'Published':'Draft'}</p><p className="text-xs text-slate-500">{c.sourceSystem} / {c.sourceOfferingId} · {c.tags.join(', ')}</p></div>{write&&<div className="flex gap-2"><button className={button} onClick={()=>{setEdit(c);setTags(c.tags.join(', '));}}>Edit</button><button className={button} disabled={busy} onClick={()=>remove(c)}>Delete</button></div>}</div>{c.description&&<p className="mt-2 whitespace-pre-wrap text-sm">{c.description}</p>}</article>)}</div>
  </>}
  {tab==='engagements'&&<><form className="flex flex-wrap gap-3" onSubmit={e=>{e.preventDefault();setFilterUser(userId.trim());setPage(0);}}><input className={field+' max-w-sm'} placeholder="Filter by mobile user ID" value={userId} onChange={e=>setUserId(e.target.value)}/><button className={button}>Search</button><label className="flex items-center gap-2"><input type="checkbox" checked={reviewOnly} onChange={e=>{setReviewOnly(e.target.checked);setPage(0);}}/>Needs identity review</label></form>
   <div className="space-y-3">{history.map(h=><article key={h.id} className="rounded-xl border bg-white p-4"><h3 className="font-semibold">{h.offeringTitle||h.sourceOfferingId}</h3><p className="text-sm">{h.customerName||'Customer'} · {h.status} · {h.matchStatus}</p><p className="break-all text-sm text-slate-600">{h.email} · {h.mobile}</p><p className="text-xs text-slate-500">Mobile user: {h.userId||'Not linked'} · {h.sourceSystem}</p></article>)}</div></>}
  {tab==='imports'&&<>{enabled!==null&&<p className={'rounded-lg p-3 '+(enabled?'bg-green-50':'bg-amber-50')}>{enabled?'Background imports enabled.':'Background imports are disabled. Requests remain queued until imports are enabled.'}</p>}
   {importAllowed&&<form className="flex gap-3" onSubmit={e=>{e.preventDefault();queue(syncUser.trim());}}><input required maxLength={200} className={field+' max-w-sm'} placeholder="Mobile user ID to synchronize" value={syncUser} onChange={e=>setSyncUser(e.target.value)}/><button className={button} disabled={busy}>Queue sync</button></form>}
   <div className="space-y-3">{jobs.map(j=><article key={j.id} className="rounded-xl border bg-white p-4"><p className="break-all font-semibold">{j.id}</p><p className="text-sm">{j.status} · attempts {j.attempts} {j.lastError?'· '+j.lastError:''}</p><p className="text-xs text-slate-500">Last completed: {j.lastCompletedAt?new Date(j.lastCompletedAt).toLocaleString():'Never'}</p>{importAllowed&&j.status!=='RUNNING'&&<button className={button+' mt-2'} disabled={busy} onClick={()=>queue(j.id)}>Retry sync</button>}</article>)}</div></>}
  {loading?<p>Loading…</p>:total===0?<p className="text-slate-500">No records yet.</p>:null}
  <footer className="flex items-center gap-3"><button className={button} disabled={page===0||loading} onClick={()=>setPage(p=>p-1)}>Previous</button><span className="text-sm">Page {page+1} · {total} records</span><button className={button} disabled={(page+1)*20>=total||loading} onClick={()=>setPage(p=>p+1)}>Next</button></footer>
 </section>;
}
