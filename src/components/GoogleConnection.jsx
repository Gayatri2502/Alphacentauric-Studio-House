import React,{useEffect,useState} from 'react';
import {ask,toast} from '../lib/notify.js';
import {getFunctions,httpsCallable} from 'firebase/functions';
import {auth} from '../lib/cloud.js';
const functions=getFunctions(auth.app,'us-central1');
export default function GoogleConnection(){
 const [status,setStatus]=useState(null),[message,setMessage]=useState(''),[url,setUrl]=useState(''),[busy,setBusy]=useState(false);
 const refresh=async()=>{try{const r=await httpsCallable(functions,'googleConnectionStatus')();setStatus(r.data);}catch{setMessage('Connection service is not available yet.');}};
 useEffect(()=>{refresh();const f=()=>refresh();window.addEventListener('focus',f);return()=>window.removeEventListener('focus',f)},[]);
 const connect=async()=>{setBusy(true);setMessage('');try{const r=await httpsCallable(functions,'startGoogleConnection')();setUrl(r.data.url);}catch{setMessage('Could not start Google authorization. Check backend setup.');}finally{setBusy(false);}};
 const disconnect=async()=>{if(!(await ask('Journey emails and meeting invitations stop until you connect Google again.',{title:'Disconnect Google?',confirmText:'Disconnect',danger:true})))return;setBusy(true);try{await httpsCallable(functions,'disconnectGoogleConnection')();setStatus({connected:false});setUrl('');toast('Google disconnected.');}catch{setMessage('Could not disconnect Google. Try again.');}finally{setBusy(false);}};
 return <div className="card" style={{padding:20,marginBottom:20}}><h3>Gmail & Calendar</h3><p>{status?.connected?`Connected as ${status.email}.`:'Connect the Alphacentauric Google account so the tracker can send emails and book meetings.'}</p>{status?.connected?<button className="btn" disabled={busy} onClick={disconnect}>Disconnect Google</button>:<><button className="btn btn-primary" disabled={busy} onClick={connect}>{busy?'Preparing…':'Connect Google'}</button>{url&&<p><a className="btn" href={url} target="_blank" rel="noreferrer">Continue to Google authorization</a></p>}</>}{message&&<p role="status">{message}</p>}<p style={{fontSize:12,color:'var(--text-muted)'}}>Client journey emails and meeting invitations are sent from this account.</p></div>
}
