import PushTestPanel from './PushTestPanel';
import {apiErrorMessage} from '../apiErrors';
import React, {useEffect, useState} from 'react';
import {Plus, Search, RefreshCw, X, Eye, Pencil, Send, MessageSquare, Megaphone} from 'lucide-react';
import {useEventAccess} from '../AuthGate';

type RecordData = {
  id?:string; version?:number; createdAt?:string; updatedAt?:string;
  scope?:string; eventId?:string; subject:string; message?:string; rating?:number|null;
  contactName?:string; contactEmail?:string; status:string; internalNotes?:string;
  name?:string; body?:string; audienceType?:string; recipients?:string[];
  recipientCount?:number; sentBy?:string; queuedAt?:string; sendError?:string;
};
type Listing={content:RecordData[];totalElements:number;page:number;size:number;totalPages:number};
type Audience={recipients:string[];count:number};
async function request<T>(url:string,method='GET',body?:unknown):Promise<T>{
 const response=await fetch(url,{method,credentials:'same-origin',headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(apiErrorMessage(data,response.status));
 return data;
}
const inputClass='w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100';
const buttonClass='inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50';
const statuses={feedback:['NEW','IN_PROGRESS','RESOLVED','ARCHIVED'],marketing:['DRAFT','READY','PREPARING','QUEUING','QUEUED','NEEDS_REVIEW','ARCHIVED']};
export default function EngagementPage({kind}:{kind:'feedback'|'marketing'}){
 const {can}=useEventAccess();const marketing=kind==='marketing';
 const [pushOpen,setPushOpen]=useState(false);
 const base='/api/v1/events/'+(marketing?'marketing/campaigns':'feedback');
 const canRead=can(`${kind}.read`),canWrite=can(`${kind}.write`),canSend=marketing&&can('marketing.send');
 const [listing,setListing]=useState<Listing>({content:[],totalElements:0,page:0,size:20,totalPages:0});
 const [page,setPage]=useState(0),[filter,setFilter]=useState(''),[search,setSearch]=useState(''),[query,setQuery]=useState('');
 const [loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [record,setRecord]=useState<RecordData|null>(null),[editing,setEditing]=useState(false),[recipientText,setRecipientText]=useState('');
 const [audience,setAudience]=useState<Audience|null>(null),[confirmSend,setConfirmSend]=useState(false);
 const [refresh,setRefresh]=useState(0);
 useEffect(()=>{if(!canRead)return;let active=true;setLoading(true);setError('');
  const params=new URLSearchParams({page:String(page),size:'20'});if(filter)params.set('status',filter);if(query)params.set('search',query);
  request<Listing>(base+'?'+params).then(data=>{if(active)setListing(data);}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[base,page,filter,query,refresh,canRead]);
 const open=async(id:string,edit=false)=>{setError('');setBusy(true);try{const data=await request<RecordData>(base+'/'+id);setRecord(data);setRecipientText((data.recipients||[]).join('\n'));setEditing(edit);setAudience(null);setConfirmSend(false);}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 const create=()=>{setError('');setRecord(marketing?{name:'',subject:'',body:'',audienceType:'MANUAL',eventId:'',recipients:[],status:'DRAFT'}:{scope:'APP',subject:'',message:'',rating:null,contactName:'',contactEmail:'',eventId:'',status:'NEW',internalNotes:''});setRecipientText('');setEditing(true);setAudience(null);setConfirmSend(false);};
 const change=(field:string,value:unknown)=>setRecord(current=>current?{...current,[field]:value}:null);
 const save=async(event:React.FormEvent)=>{event.preventDefault();if(!record)return;setBusy(true);setError('');
  try{let body:unknown;
   if(marketing)body={name:record.name,subject:record.subject,body:record.body,audienceType:record.audienceType,eventId:record.audienceType==='EVENT_REGISTRANTS'?record.eventId:null,
     recipients:record.audienceType==='MANUAL'?recipientText.split(/[\n,;]/).map(v=>v.trim()).filter(Boolean):[],status:record.status,version:record.version};
   else body={scope:record.scope,eventId:record.scope==='EVENT'?record.eventId:null,subject:record.subject,message:record.message,rating:record.rating||null,contactName:record.contactName,contactEmail:record.contactEmail||null,status:record.status,internalNotes:record.internalNotes,version:record.version};
   const saved=await request<RecordData>(record.id?base+'/'+record.id:base,record.id?'PUT':'POST',body);setRecord(saved);setEditing(false);setRefresh(v=>v+1);setNotice('Saved successfully.');
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 };
 const preview=async()=>{if(!record?.id)return;setBusy(true);setError('');try{const result=await request<Audience>(base+'/'+record.id+'/audience');setAudience(result);setConfirmSend(true);}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 const send=async()=>{if(!record?.id||!audience)return;setBusy(true);setError('');try{
  const saved=await request<RecordData>(base+'/'+record.id+'/send','POST',{version:record.version,recipients:audience.recipients});setRecord(saved);setConfirmSend(false);setRefresh(v=>v+1);
  setNotice(saved.status==='QUEUING'?'Campaign accepted. Emails are being queued in the background.':saved.status==='QUEUED'?'Campaign queued for email delivery.':'Dispatch needs review. Inspect the campaign before attempting any further sends.');
 }catch(e){setError((e as Error).message+' Reload the campaign before retrying; dispatch may already have started.');setRefresh(v=>v+1);}finally{setBusy(false);}};
 const editable=canWrite&&(!marketing||!['PREPARING','QUEUING','QUEUED','NEEDS_REVIEW'].includes(record?.status||''));
 const detail=(label:string,value:unknown)=><div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-900">{value===null||value===undefined||value===''?'—':String(value)}</dd></div>;
 if(!canRead)return <section className="rounded-xl border bg-white p-8"><h1 className="text-xl font-bold">{marketing?'Marketing':'Feedback'}</h1><p className="mt-2 text-slate-600">Ask an administrator for {kind}.read access.</p></section>;
 return <section className="space-y-5">
  <header className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">GHA ADMIN</p><h1 className="mt-1 text-2xl font-bold">{marketing?'Marketing campaigns':'Feedback inbox'}</h1><p className="mt-1 text-sm text-slate-500">{marketing?'Prepare email campaigns, preview recipients, and dispatch with approval.':'Record and follow up on feedback about the app or a specific event.'}</p></div>
   {marketing&&canSend&&<button className={buttonClass} onClick={()=>setPushOpen(true)}><Send size={16}/>Test push notification</button>}
   {canWrite&&<button className={buttonClass} onClick={create}><Plus size={16}/>{marketing?'Create campaign':'Record feedback'}</button>}
  </header>
  {marketing&&canSend&&pushOpen&&<PushTestPanel onClose={()=>setPushOpen(false)}/>}
  {error&&!record&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
  {notice&&<p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
  <div className="flex flex-wrap gap-3"><form className="flex gap-2" onSubmit={e=>{e.preventDefault();setPage(0);setQuery(search);}}><input aria-label="Search" maxLength={200} className={inputClass} placeholder={marketing?'Search campaigns':'Search feedback subjects'} value={search} onChange={e=>setSearch(e.target.value)}/><button className={buttonClass}><Search size={16}/>Search</button></form>
   <select aria-label="Filter by status" className="rounded-lg border px-3 text-sm" value={filter} onChange={e=>{setFilter(e.target.value);setPage(0);}}><option value="">All statuses</option>{statuses[kind].map(value=><option key={value}>{value}</option>)}</select><button className={buttonClass} onClick={()=>setRefresh(v=>v+1)}><RefreshCw size={16}/>Refresh</button>
  </div>
  <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-slate-600"><tr><th className="p-4">{marketing?'Campaign':'Subject'}</th><th className="p-4">{marketing?'Audience':'Scope'}</th><th className="p-4">Status</th><th className="p-4">Updated</th><th className="p-4 text-right">Actions</th></tr></thead><tbody className="divide-y">
   {loading?<tr><td colSpan={5} className="p-10 text-center text-slate-500">Loading…</td></tr>:listing.content.length===0?<tr><td colSpan={5} className="p-12 text-center text-slate-500">{marketing?<Megaphone className="mx-auto mb-3"/>:<MessageSquare className="mx-auto mb-3"/>}No records found.</td></tr>:listing.content.map(item=><tr key={item.id}><td className="p-4"><p className="font-semibold">{marketing?item.name:item.subject}</p><p className="mt-1 text-xs text-slate-500">{marketing?item.subject:item.contactName||'No contact name'}</p></td><td className="p-4">{marketing?item.audienceType:item.scope}{item.eventId&&<p className="text-xs text-slate-500">Event: {item.eventId}</p>}</td><td className="p-4"><span className="rounded bg-slate-100 px-2 py-1 text-xs font-semibold">{item.status}</span></td><td className="p-4 text-xs text-slate-500">{item.updatedAt?new Date(item.updatedAt).toLocaleString():'—'}</td><td className="p-4"><div className="flex justify-end gap-2"><button className={buttonClass} disabled={busy} onClick={()=>open(item.id!)}><Eye size={14}/>View</button>{canWrite&&(!marketing||!['PREPARING','QUEUING','QUEUED','NEEDS_REVIEW'].includes(item.status))&&<button className={buttonClass} disabled={busy} onClick={()=>open(item.id!,true)}><Pencil size={14}/>Edit</button>}</div></td></tr>)}
  </tbody></table></div>
  <div className="flex items-center justify-between text-sm"><p>{listing.totalElements} records · Page {page+1} of {Math.max(1,listing.totalPages)}</p><div className="flex gap-2"><button className={buttonClass} disabled={page===0||loading} onClick={()=>setPage(v=>v-1)}>Previous</button><button className={buttonClass} disabled={page+1>=listing.totalPages||loading} onClick={()=>setPage(v=>v+1)}>Next</button></div></div>
  {record&&<div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4"><section role="dialog" aria-modal="true" aria-label={marketing?'Campaign details':'Feedback details'} className="my-8 max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"><div className="mb-5 flex items-center justify-between"><h2 className="text-xl font-bold">{editing?(record.id?'Edit':'New'):'View'} {marketing?'campaign':'feedback'}</h2><button aria-label="Close" disabled={busy} onClick={()=>{setRecord(null);setError('');}}><X/></button></div>
   {error&&<p role="alert" className="mb-4 rounded bg-red-50 p-3 text-sm text-red-700">{error}</p>}
   {editing&&editable?<form onSubmit={save} className="space-y-4">
    {marketing?<><label className="block text-sm font-semibold">Campaign name<input className={inputClass} required maxLength={200} value={record.name||''} onChange={e=>change('name',e.target.value)}/></label><label className="block text-sm font-semibold">Email subject<input className={inputClass} required maxLength={200} value={record.subject} onChange={e=>change('subject',e.target.value)}/></label><label className="block text-sm font-semibold">Email body (plain text)<textarea className={inputClass} required rows={7} maxLength={20000} value={record.body||''} onChange={e=>change('body',e.target.value)}/></label><label className="block text-sm font-semibold">Audience<select className={inputClass} value={record.audienceType} onChange={e=>change('audienceType',e.target.value)}><option value="MANUAL">Manual email list</option><option value="EVENT_REGISTRANTS">Event registrants</option></select></label>{record.audienceType==='MANUAL'?<label className="block text-sm font-semibold">Recipient emails<textarea className={inputClass} rows={4} placeholder="One email per line (maximum 500)" value={recipientText} onChange={e=>setRecipientText(e.target.value)}/></label>:<label className="block text-sm font-semibold">Registration event ID<input className={inputClass} required maxLength={200} value={record.eventId||''} onChange={e=>change('eventId',e.target.value)}/><span className="text-xs font-normal text-slate-500">Uses all registration snapshots for this event, including unpaid registrations. Maximum 500 registrations.</span></label>}</>:<>
     <label className="block text-sm font-semibold">Feedback scope<select className={inputClass} value={record.scope} onChange={e=>{change('scope',e.target.value);change('eventId','');}}><option value="APP">General app feedback</option><option value="EVENT">Event feedback</option></select></label>{record.scope==='EVENT'&&<label className="block text-sm font-semibold">Event ID<input className={inputClass} required maxLength={200} value={record.eventId||''} onChange={e=>change('eventId',e.target.value)}/></label>}
     <label className="block text-sm font-semibold">Subject<input className={inputClass} required maxLength={200} value={record.subject} onChange={e=>change('subject',e.target.value)}/></label><label className="block text-sm font-semibold">Feedback<textarea className={inputClass} required rows={5} maxLength={10000} value={record.message||''} onChange={e=>change('message',e.target.value)}/></label><label className="block text-sm font-semibold">Rating<select className={inputClass} value={record.rating||''} onChange={e=>change('rating',e.target.value?Number(e.target.value):null)}><option value="">Not provided</option>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n} / 5</option>)}</select></label><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-semibold">Contact name<input className={inputClass} maxLength={100} value={record.contactName||''} onChange={e=>change('contactName',e.target.value)}/></label><label className="text-sm font-semibold">Contact email<input className={inputClass} type="email" maxLength={254} value={record.contactEmail||''} onChange={e=>change('contactEmail',e.target.value)}/></label></div><label className="block text-sm font-semibold">Internal notes<textarea className={inputClass} rows={3} maxLength={10000} value={record.internalNotes||''} onChange={e=>change('internalNotes',e.target.value)}/></label>
    </>}
    <label className="block text-sm font-semibold">Status<select className={inputClass} value={record.status} onChange={e=>change('status',e.target.value)}>{(marketing?['DRAFT','READY','ARCHIVED']:statuses.feedback).map(value=><option key={value}>{value}</option>)}</select></label><div className="flex gap-3"><button disabled={busy} className={buttonClass}>{busy?'Saving…':'Save'}</button><button type="button" disabled={busy} className={buttonClass} onClick={()=>{setRecord(null);setError('');}}>Cancel</button></div>
   </form>:<><dl className="grid gap-5 sm:grid-cols-2">{marketing?<>{detail('Campaign',record.name)}{detail('Status',record.status)}{detail('Subject',record.subject)}{detail('Audience',record.audienceType)}{detail('Event ID',record.eventId)}{detail('Recipients',record.recipients?.join('\n'))}<div className="sm:col-span-2">{detail('Body',record.body)}</div>{detail('Queued at',record.queuedAt)}{detail('Recipient count',record.recipientCount)}{detail('Sent by',record.sentBy)}{record.sendError&&<div className="sm:col-span-2 text-red-700">{record.sendError}</div>}</>:<>{detail('Scope',record.scope)}{detail('Event ID',record.eventId)}{detail('Subject',record.subject)}{detail('Status',record.status)}{detail('Contact',record.contactName)}{detail('Email',record.contactEmail)}{detail('Rating',record.rating)}<div className="sm:col-span-2">{detail('Feedback',record.message)}</div><div className="sm:col-span-2">{detail('Internal notes',record.internalNotes)}</div></>}{detail('Created',record.createdAt)}{detail('Updated',record.updatedAt)}</dl>
    <div className="mt-6 flex gap-3">{editable&&<button className={buttonClass} onClick={()=>setEditing(true)}><Pencil size={14}/>Edit</button>}{canSend&&record.status==='READY'&&<button className={buttonClass} disabled={busy} onClick={preview}><Send size={14}/>{busy?'Loading…':'Preview & send'}</button>}{record.id&&<button className={buttonClass} disabled={busy} onClick={()=>open(record.id!)}>Reload</button>}</div>
    {marketing&&<p className="mt-4 text-xs text-slate-500">Queued means RabbitMQ accepted the messages, not that recipients received them. Review notification-service logs/DLQ for delivery failures.</p>}
    {confirmSend&&audience&&<div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4"><h3 className="font-bold">Confirm email campaign</h3><p className="mt-2 text-sm">Send “{record.subject}” to {audience.count} distinct recipients? Confirm this audience is appropriate for this campaign.</p><pre className="my-3 max-h-40 overflow-auto whitespace-pre-wrap text-xs">{audience.recipients.join('\n')||'No recipients'}</pre><div className="flex gap-3"><button className={buttonClass} disabled={busy||audience.count===0} onClick={send}>{busy?'Queuing…':`Send to ${audience.count} recipients`}</button><button className={buttonClass} disabled={busy} onClick={()=>setConfirmSend(false)}>Cancel</button></div></div>}
   </>}
  </section></div>}
 </section>;
}
