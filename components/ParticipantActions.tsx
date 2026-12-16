'use client';

import {useState} from 'react';
import {useRouter} from 'next/navigation';

export default function ParticipantActions({id,active}:{id:string;active:boolean}){
  const router=useRouter();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function update(){
    const reason=window.prompt(active?'Reason for deactivating this account:':'Reason for reactivating this account:');
    if(!reason?.trim())return;
    setBusy(true);setError('');
    try{
      const response=await fetch(`/api/admin/participants/${id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({active:!active,reason})});
      const result=await response.json();
      if(!response.ok){setError(result.error||'Could not update account.');setBusy(false);return;}
      router.refresh();
    }catch{
      setError('Could not reach the Forum. Try again.');
      setBusy(false);
    }
  }
  return <div><button className="button-outline" disabled={busy} onClick={update}>{active?'Deactivate':'Reactivate'}</button>{error&&<p className="form-error" role="alert">{error}</p>}</div>;
}
