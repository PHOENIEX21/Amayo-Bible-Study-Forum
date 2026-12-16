'use client';

import {useRouter} from 'next/navigation';
import {useState} from 'react';

export default function QuizActions({id,status}:{id:string;status:string}){
  const router=useRouter();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function act(action:'PUBLISH'|'CLOSE'|'ARCHIVE'|'DUPLICATE'){
    let reason:string|undefined;
    if(action==='ARCHIVE'){
      reason=window.prompt('Why are you archiving this quiz?')||undefined;
      if(!reason?.trim())return;
    }
    setBusy(true);setError('');
    try{
      const response=await fetch(`/api/admin/quizzes/${id}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,reason})});
      const result=await response.json();
      if(!response.ok){setError(result.error||'Could not complete the quiz action.');setBusy(false);return;}
      if(action==='DUPLICATE')router.push(`/admin/quizzes/${result.id}`);
      else router.refresh();
    }catch{
      setError('Could not reach the Forum. Try again.');
      setBusy(false);
    }
  }
  return <div className="quiz-actions">
    {error&&<p className="form-error" role="alert">{error}</p>}
    <button className="button-primary" disabled={busy||status!=='DRAFT'} onClick={()=>act('PUBLISH')}>Publish quiz</button>
    <button className="button-outline" disabled={busy||status!=='PUBLISHED'} onClick={()=>act('CLOSE')}>Close quiz</button>
    <button className="button-outline" disabled={busy||status==='ARCHIVED'} onClick={()=>act('ARCHIVE')}>Archive</button>
    <button className="button-outline" disabled={busy} onClick={()=>act('DUPLICATE')}>Duplicate as draft</button>
  </div>;
}
