import React,{useEffect,useRef,useState} from 'react';
import {apiErrorMessage} from '../apiErrors';

type Device={installationId:string;userId:string;name?:string;email?:string;platform:string;updatedAt?:string};
type Directory={content:Device[];totalElements:number;page:number;size:number};
type Result={installationId:string;testId:string;status:string};
const base='/api/v1/events/marketing/push-tests';
const input='mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
const button='rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold disabled:opacity-50';
async function request<T>(url:string,method='GET',body?:unknown):Promise<T>{
 const response=await fetch(url,{method,credentials:'same-origin',headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
 const value=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(apiErrorMessage(value,response.status));
 return value;
}
export default function PushTestPanel({onClose}:{onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [mode,setMode]=useState<'selected'|'all'|'token'>('selected');
 const [directory,setDirectory]=useState<Directory>({content:[],totalElements:0,page:0,size:20});
 const [page,setPage]=useState(0),[refresh,setRefresh]=useState(0),[loading,setLoading]=useState(true),[loadError,setLoadError]=useState(false);
 const [selected,setSelected]=useState<string[]>([]),[token,setToken]=useState('');
 const [results,setResults]=useState<Result[]>([]);
 const [title,setTitle]=useState('Welcome to GHA'),[body,setBody]=useState('Your push notifications are working.');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 useEffect(()=>{dialog.current?.showModal();},[]);
 useEffect(()=>{
  let current=true;setLoading(true);setLoadError(false);setError('');
  request<Directory>(base+'/registered-devices?page='+page+'&size=20')
   .then(value=>{if(current)setDirectory(value);})
   .catch(e=>{if(current){setLoadError(true);setError(e instanceof Error?e.message:'Unable to load devices.');}})
   .finally(()=>{if(current)setLoading(false);});
  return ()=>{current=false;};
 },[page,refresh]);
 async function send(event:React.FormEvent){
  event.preventDefault();setBusy(true);setError('');setNotice('');setResults([]);
  try{
   const target=mode==='token'?{token:token.trim()}:{allDevices:mode==='all',installationIds:mode==='all'?[]:selected};
   const result=await request<{message:string;testId:string;results:Result[]}>(base,'POST',{...target,title:title.trim(),body:body.trim()});
   setNotice(result.message+' Batch ID: '+result.testId);setResults(result.results);
  }catch(e){setError(e instanceof Error?e.message:'Unable to queue push test.');}finally{setBusy(false);}
 }
 const count=mode==='all'?directory.totalElements:selected.length;
 return <dialog ref={dialog} onCancel={event=>{event.preventDefault();if(!busy)onClose();}} aria-labelledby="push-test-heading" className="fixed inset-0 m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-3xl overflow-y-auto rounded-2xl border-0 bg-white p-6 shadow-xl backdrop:bg-slate-950/50">
  <div className="mb-5 flex items-start justify-between gap-4"><div><h2 id="push-test-heading" className="text-xl font-bold">Test push notification</h2><p className="mt-1 text-sm text-slate-600">Registered devices load automatically. Choose specific devices or all active registered devices across app users.</p></div><button type="button" className={button} onClick={onClose} disabled={busy}>Close</button></div>
  <div className="space-y-4">
   {error&&<p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">{error}</p>}
   {notice&&<p role="status" className="rounded bg-violet-50 p-3 text-sm text-violet-900">{notice}</p>}
   {results.length>0&&<ul className="space-y-1 text-sm" aria-label="Per-device queue results">{results.map(result=><li key={result.testId} className="break-all">{result.installationId}: <strong>{result.status}</strong> · {result.testId}</li>)}</ul>}
   <form onSubmit={send} className="space-y-4">
    <fieldset disabled={busy} className="space-y-4">
     <label className="block text-sm font-semibold">Destination<select className={input} value={mode} onChange={e=>{setMode(e.target.value as typeof mode);setNotice('');setResults([]);}}><option value="selected">Select registered devices</option><option value="all">All registered devices</option><option value="token">Paste Expo push token (manual)</option></select></label>
     {mode==='token'?<label className="block text-sm font-semibold">Expo push token<input className={input} required maxLength={250} autoComplete="off" spellCheck={false} placeholder="ExpoPushToken[…]" value={token} onChange={e=>setToken(e.target.value)}/></label>:<div className="rounded-lg border p-3 space-y-3">
      <div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold">{directory.totalElements} active registered devices · {count} selected</p><button type="button" className={button} disabled={loading||busy} onClick={()=>setRefresh(v=>v+1)}>Refresh</button></div>
      {mode==='all'&&<p className="text-sm text-violet-800">This test targets every active registered device across users, including devices on other pages. The list is refreshed on the server before sending.</p>}
      <p className="text-xs text-slate-500">Maximum 100 devices per test. Disabled and signed-out installations are excluded.</p>
      {loading?<p role="status" className="p-4 text-sm">Loading registered devices…</p>:directory.content.length===0?<p className="p-4 text-sm text-slate-600">No active devices found. Users must enable notifications in the app.</p>:<ul className="max-h-64 overflow-y-auto divide-y">{directory.content.map(d=><li key={d.installationId}><label className="flex items-start gap-3 py-3 text-sm"><input className="mt-1" type="checkbox" disabled={mode==='all'||(!selected.includes(d.installationId)&&selected.length>=100)} checked={mode==='all'||selected.includes(d.installationId)} onChange={e=>setSelected(values=>e.target.checked?[...values,d.installationId]:values.filter(id=>id!==d.installationId))}/><span className="min-w-0"><span className="block font-semibold">{d.name||'App user'} · {d.platform}</span><span className="block text-slate-600">{d.email||d.userId}</span><span className="block break-all text-xs text-slate-500">Device: {d.installationId}{d.updatedAt?' · Updated '+new Date(d.updatedAt).toLocaleString():''}</span></span></label></li>)}</ul>}
      <div className="flex items-center justify-between gap-2 text-sm"><span>Page {page+1} of {Math.max(1,Math.ceil(directory.totalElements/20))}</span><div className="flex gap-2"><button type="button" className={button} disabled={loading||page===0} onClick={()=>setPage(v=>v-1)}>Previous</button><button type="button" className={button} disabled={loading||(page+1)*20>=directory.totalElements} onClick={()=>setPage(v=>v+1)}>Next</button></div></div>
     </div>}
     <label className="block text-sm font-semibold">Title<input className={input} required maxLength={100} value={title} onChange={e=>setTitle(e.target.value)}/></label>
     <label className="block text-sm font-semibold">Message<textarea className={input} required rows={3} maxLength={1000} value={body} onChange={e=>setBody(e.target.value)}/></label>
     <button type="submit" className={button+' bg-violet-700 text-white'} disabled={busy||!title.trim()||!body.trim()||(mode==='token'?!token.trim():loading||loadError||count===0||count>100)}>{busy?'Sending…':mode==='token'?'Send test notification':'Send test to '+count+' '+(mode==='all'?'registered':'selected')+' devices'}</button>
    </fieldset>
   </form>
  </div>
 </dialog>;
}
