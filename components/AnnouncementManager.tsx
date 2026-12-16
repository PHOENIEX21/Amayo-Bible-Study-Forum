'use client';

import {useRouter} from 'next/navigation';
import {useState} from 'react';

export type Announcement={
  id:string;
  title:string;
  body:string;
  status:'PUBLISHED'|'ARCHIVED';
  publishedAt:string;
};

function formatTime(value:string,timeZone:string){
  return new Intl.DateTimeFormat('en-NG',{dateStyle:'medium',timeStyle:'short',timeZone}).format(new Date(value));
}

export default function AnnouncementManager({announcements,timeZone,canManage}:{announcements:Announcement[];timeZone:string;canManage:boolean}){
  const router=useRouter();
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');

  async function publish(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=event.currentTarget;
    setBusy('publish');
    setError('');
    setMessage('');
    try{
      const response=await fetch('/api/admin/announcements',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          title:String(new FormData(form).get('title')||''),
          body:String(new FormData(form).get('body')||'')
        })
      });
      const result=await response.json();
      if(!response.ok){
        setError(result.error||'Could not publish the announcement.');
        return;
      }
      form.reset();
      setMessage('Your announcement is now visible to Forum members.');
      router.refresh();
    }catch{
      setError('Could not reach the Forum. Try again.');
    }finally{
      setBusy('');
    }
  }

  async function updateStatus(announcement:Announcement){
    const status=announcement.status==='PUBLISHED'?'ARCHIVED':'PUBLISHED';
    if(status==='ARCHIVED'&&!window.confirm('Archive this announcement? Members will no longer see it in the current announcements list.'))return;
    setBusy(announcement.id);
    setError('');
    setMessage('');
    try{
      const response=await fetch(`/api/admin/announcements/${announcement.id}`,{
        method:'PATCH',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({status})
      });
      const result=await response.json();
      if(!response.ok){
        setError(result.error||'Could not update the announcement.');
        return;
      }
      setMessage(status==='ARCHIVED'?'Announcement archived.':'Announcement restored.');
      router.refresh();
    }catch{
      setError('Could not reach the Forum. Try again.');
    }finally{
      setBusy('');
    }
  }

  return <div className="announcement-layout">
    {canManage&&<section className="panel">
      <h2>Publish an update</h2>
      <p>Updates are immediately visible to signed-in Forum members.</p>
      <form className="announcement-form" onSubmit={publish}>
        <label className="field">Title
          <input name="title" minLength={3} maxLength={140} required/>
        </label>
        <label className="field">Announcement
          <textarea name="body" minLength={2} maxLength={5000} rows={5} required/>
        </label>
        <button className="button-primary" type="submit" disabled={busy!==''}>{busy==='publish'?'Publishing…':'Publish announcement'}</button>
      </form>
    </section>}
    {error&&<p className="form-error" role="alert">{error}</p>}
    {message&&<p className="session-notice" role="status">{message}</p>}
    {announcements.length?announcements.map(announcement=><article className="panel announcement-card" key={announcement.id}>
      <div className="announcement-head"><div>{canManage&&<span className={`status ${announcement.status==='PUBLISHED'?'published':'archived'}`}>{announcement.status}</span>}<h2>{announcement.title}</h2><p className="discussion-meta">{formatTime(announcement.publishedAt,timeZone)}</p></div>
        {canManage&&<button className="button-outline" type="button" disabled={busy!==''} onClick={()=>updateStatus(announcement)}>{busy===announcement.id?'Saving…':announcement.status==='PUBLISHED'?'Archive':'Restore'}</button>}
      </div>
      <p className="announcement-body">{announcement.body}</p>
    </article>):<section className="empty-state"><h2>No announcements yet</h2><p>Post a Forum update when members should hear from you.</p></section>}
  </div>;
}
