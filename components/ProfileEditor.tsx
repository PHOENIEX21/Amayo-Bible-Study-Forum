'use client';

import {useState} from 'react';

type Profile={fullName:string;email:string;phone:string;profilePhotoUrl:string;active:boolean;privacyAccepted:boolean};

export default function ProfileEditor({profile}:{profile:Profile}){
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setMessage('');
    const form=new FormData(event.currentTarget);
    try{
      const response=await fetch('/api/profile',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        fullName:form.get('fullName'),phone:form.get('phone')||'',
        profilePhotoUrl:form.get('profilePhotoUrl')||'',
        privacyAccepted:form.has('privacyAccepted')
      })});
      const result=await response.json();
      setMessage(response.ok?'Your profile has been updated.':(result.error||'Could not update your profile.'));
    }catch{
      setMessage('Could not reach the Forum. Check your connection and try again.');
    }finally{
      setBusy(false);
    }
  }
  return <form className="panel" onSubmit={submit}>
    {message&&<p role="status">{message}</p>}
    <div className="form-grid">
      <div className="field"><label htmlFor="fullName">Full name</label><input id="fullName" name="fullName" defaultValue={profile.fullName} required minLength={2} maxLength={100}/></div>
      <div className="field"><label htmlFor="email">Email</label><input id="email" value={profile.email} disabled/></div>
      <div className="field"><label htmlFor="phone">Phone number</label><input id="phone" name="phone" defaultValue={profile.phone} maxLength={30}/></div>
      <div className="field"><label htmlFor="photo">Profile photo URL (optional)</label><input id="photo" type="url" name="profilePhotoUrl" defaultValue={profile.profilePhotoUrl} maxLength={500}/></div>
    </div>
    <label className="privacy-note"><input type="checkbox" name="privacyAccepted" required defaultChecked={profile.privacyAccepted}/> I understand how my information is used. See our <a href="/privacy"><u>privacy notice</u></a>.</label>
    <button className="button-primary" disabled={busy||!profile.active}>{busy?'Saving…':'Save profile'}</button>
  </form>;
}
