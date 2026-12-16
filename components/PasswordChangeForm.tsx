'use client';

import {useState} from 'react';

export default function PasswordChangeForm(){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');

  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=event.currentTarget;
    const values=new FormData(form);
    const newPassword=String(values.get('newPassword')||'');
    const confirmPassword=String(values.get('confirmPassword')||'');
    setError('');
    setMessage('');
    if(newPassword!==confirmPassword){
      setError('The new passwords do not match.');
      return;
    }
    setBusy(true);
    try{
      const response=await fetch('/api/profile/password',{
        method:'PATCH',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          currentPassword:String(values.get('currentPassword')||''),
          newPassword
        })
      });
      const result=await response.json();
      if(!response.ok){
        setError(result.error||'Could not change your password.');
        return;
      }
      form.reset();
      setMessage(result.message||'Your password has been changed.');
    }catch{
      setError('Could not reach the Forum. Try again.');
    }finally{
      setBusy(false);
    }
  }

  return <section className="panel security-panel">
    <h2>Password and sessions</h2>
    <p>Change your password to sign out other devices and browsers. You will remain signed in here.</p>
    {error&&<p className="form-error" role="alert">{error}</p>}
    {message&&<p className="session-notice" role="status">{message}</p>}
    <form className="security-form" onSubmit={submit}>
      <label className="field">Current password
        <input name="currentPassword" type="password" autoComplete="current-password" maxLength={128} required/>
      </label>
      <label className="field">New password (at least 10 characters; maximum 72 UTF-8 bytes)
        <input name="newPassword" type="password" autoComplete="new-password" minLength={10} maxLength={128} required/>
      </label>
      <label className="field">Confirm new password
        <input name="confirmPassword" type="password" autoComplete="new-password" minLength={10} maxLength={128} required/>
      </label>
      <button className="button-outline" type="submit" disabled={busy}>{busy?'Updating password…':'Change password'}</button>
    </form>
  </section>;
}
