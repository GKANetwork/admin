import React,{useState} from 'react';
import {apiErrorMessage} from '../apiErrors';

type Device={installationId:string;platform:string;updatedAt?:string};
const base='/api/v1/events/marketing/push-tests';
const input='mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
const button='rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold disabled:opacity-50';
async function request<T>(url:string,method='GET',body?:unknown):Promise<T>{
 const response=await fetch(url,{method,credentials:'same-origin',headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
 const value=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(apiErrorMessage(value,response.status));
 return value;
}
export default function PushTestPanel(){
 const [mode,setMode]=useState<'device'|'token'>('device');
 const [userId,setUserId]=useState(''),[loadedUser,setLoadedUser]=useState(''),[devices,setDevices]=useState<Device[]>([]);
 const [selected,setSelected]=useState<string[]>([]),[allDevices,setAllDevices]=useState(false),[token,setToken]=useState('');
 const [results,setResults]=useState<{installationId:string;testId:string;status:string}[]>([]);
 const [title,setTitle]=useState('Welcome to GHA'),[body,setBody]=useState('Your push notifications are working.');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 async function load(){
  setBusy(true);setError('');setNotice('');setResults([]);setDevices([]);setSelected([]);setAllDevices(false);setLoadedUser('');
  try{const id=userId.trim();const list=await request<Device[]>(base+'/devices?userId='+encodeURIComponent(id));setDevices(list);setLoadedUser(id);if(!list.length)setNotice('No active devices. Ask the user to enable notifications in the app.');}
  catch(e){setError(e instanceof Error?e.message:'Unable to load devices.');}finally{setBusy(false);}
 }
 async function send(event:React.FormEvent){
  event.preventDefault();setBusy(true);setError('');setNotice('');setResults([]);
  try{
   const target=mode==='device'?{userId:loadedUser,allDevices,installationIds:allDevices?[]:selected}:{token:token.trim()};
   const result=await request<{message:string;testId:string;results:{installationId:string;testId:string;status:string}[]}>(base,'POST',{...target,title:title.trim(),body:body.trim()});
   setNotice(result.message+' Batch ID: '+result.testId);setResults(result.results);
  }catch(e){setError(e instanceof Error?e.message:'Unable to queue push test.');}finally{setBusy(false);}
 }
 return <section className="rounded-xl border border-violet-200 bg-white p-5 space-y-4" aria-labelledby="push-test-heading">
  <div><h2 id="push-test-heading" className="text-lg font-bold">Test push notification</h2><p className="mt-1 text-sm text-slate-600">Send a test to selected devices or all active devices belonging to one app user. Check each phone to confirm delivery.</p></div>
  {error&&<p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">{error}</p>}
  {notice&&<p role="status" className="rounded bg-violet-50 p-3 text-sm text-violet-900">{notice}</p>}
  {results.length>0&&<ul className="space-y-1 text-sm" aria-label="Per-device queue results">{results.map(result=><li key={result.testId} className="break-all">{result.installationId}: <strong>{result.status}</strong> · {result.testId}</li>)}</ul>}
  <form onSubmit={send} className="space-y-4">
   <fieldset disabled={busy} className="space-y-4">
    <label className="block text-sm font-semibold">Destination<select className={input} value={mode} onChange={e=>{setMode(e.target.value as 'device'|'token');setNotice('');setError('');}}><option value="device">Registered app device</option><option value="token">Paste Expo push token</option></select></label>
    {mode==='device'?<>
     <div className="flex items-end gap-2"><label className="flex-1 text-sm font-semibold">App user ID<input className={input} maxLength={200} value={userId} onChange={e=>{setUserId(e.target.value);setLoadedUser('');setSelected([]);setAllDevices(false);setDevices([]);}} placeholder="User-service user ID"/></label><button type="button" className={button} disabled={busy||!userId.trim()} onClick={load}>{busy?'Working…':'Load devices'}</button></div>
     {devices.length>0&&<fieldset className="rounded-lg border p-3 space-y-2"><legend className="px-1 text-sm font-semibold">Devices ({allDevices?devices.length:selected.length} selected)</legend>
      <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={allDevices} onChange={e=>{setAllDevices(e.target.checked);setSelected([]);}}/>All active devices for this user</label>
      <p className="text-xs text-slate-500">All devices are resolved again when sending, including devices registered since this list was loaded.</p>
      {devices.map(d=><label key={d.installationId} className="flex items-start gap-2 text-sm"><input type="checkbox" disabled={allDevices} checked={allDevices||selected.includes(d.installationId)} onChange={e=>setSelected(values=>e.target.checked?[...values,d.installationId]:values.filter(id=>id!==d.installationId))}/><span className="break-all">{d.platform} · {d.installationId}{d.updatedAt?' · '+new Date(d.updatedAt).toLocaleString():''}</span></label>)}
     </fieldset>}
    </>:<label className="block text-sm font-semibold">Expo push token<input className={input} required maxLength={250} autoComplete="off" spellCheck={false} placeholder="ExpoPushToken[…]" value={token} onChange={e=>setToken(e.target.value)}/></label>}
    <label className="block text-sm font-semibold">Title<input className={input} required maxLength={100} value={title} onChange={e=>setTitle(e.target.value)}/></label>
    <label className="block text-sm font-semibold">Message<textarea className={input} required rows={3} maxLength={1000} value={body} onChange={e=>setBody(e.target.value)}/></label>
    <button type="submit" className={button+' bg-violet-700 text-white'} disabled={busy||!title.trim()||!body.trim()||(mode==='device'?(!loadedUser||(!allDevices&&!selected.length)):!token.trim())}>{busy?'Working…':mode==='device'?'Send test to '+(allDevices?'all active devices':selected.length+' selected devices'):'Send test notification'}</button>
   </fieldset>
  </form>
 </section>;
}
