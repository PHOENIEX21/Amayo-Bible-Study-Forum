'use client';

import {useState} from 'react';

export default function AuthForm({mode}:{mode:'login'|'register'}){
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [showPassword,setShowPassword]=useState(false);
  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();setError('');setBusy(true);
    const form=new FormData(event.currentTarget);
    const entries=Object.fromEntries(form.entries());
    const body=mode==='register'?{...entries,privacyAccepted:form.has('privacyAccepted')}:entries;
    try{
      const response=await fetch(`/api/auth/${mode}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      const result=await response.json();
      if(!response.ok){setError(result.error||'Could not continue.');setBusy(false);return;}
      const destination=mode==='register'?'/profile':result.role==='ADMIN'?'/admin/quizzes':'/participant';
      window.location.replace(destination);
    }catch{
      setError('Could not reach the Forum. Check your connection and try again.');
      setBusy(false);
    }
  }
  return <form onSubmit={submit}>
    {error&&<p className="form-error" role="alert">{error}</p>}
    {mode==='register'&&<><div className="field"><label htmlFor="fullName">Full name</label><input id="fullName" name="fullName" required minLength={2} maxLength={100} autoComplete="name"/></div><div className="field"><label htmlFor="phone">Phone number (optional)</label><input id="phone" name="phone" type="tel" maxLength={30} autoComplete="tel"/></div></>}
    <div className="field"><label htmlFor="email">Email</label><input id="email" name="email" type="email" required autoComplete="email"/></div>
    <div className="field"><label htmlFor="password">Password</label><div className="password-input-wrap"><input id="password" name="password" type={showPassword?'text':'password'} required minLength={mode==='register'?10:1} maxLength={128} autoComplete={mode==='register'?'new-password':'current-password'}/><button className="password-toggle" type="button" onClick={()=>setShowPassword(current=>!current)} aria-pressed={showPassword} aria-label={showPassword?'Hide password':'Show password'}>{showPassword?'Hide':'View'}</button></div>{mode==='register'&&<small>Use at least 10 characters and no more than 72 UTF-8 bytes.</small>}</div>
    {mode==='register'&&<label className="privacy-note"><input type="checkbox" name="privacyAccepted" required/> I understand how my information is used. See our <a href="/privacy"><u>privacy notice</u></a>.</label>}
    <button className="button-primary" style={{width:'100%',marginTop:16}} disabled={busy}>{busy?'Please wait…':mode==='register'?'Create participant account':'Sign in'}</button>
  </form>;
}
