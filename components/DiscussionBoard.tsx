'use client';

import {useRouter} from 'next/navigation';
import {useState} from 'react';

export type DiscussionReply={
  id:string;
  body:string;
  authorName:string;
  createdAt:string;
};

export type DiscussionTopic={
  id:string;
  title:string;
  body:string;
  authorName:string;
  createdAt:string;
  replies:DiscussionReply[];
};

function formatTime(value:string,timeZone:string){
  return new Intl.DateTimeFormat('en-NG',{dateStyle:'medium',timeStyle:'short',timeZone}).format(new Date(value));
}

export default function DiscussionBoard({topics,timeZone}:{topics:DiscussionTopic[];timeZone:string}){
  const router=useRouter();
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');

  async function createTopic(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=event.currentTarget;
    setBusy('topic');
    setError('');
    setMessage('');
    try{
      const response=await fetch('/api/discussions',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          title:String(new FormData(form).get('title')||''),
          body:String(new FormData(form).get('body')||'')
        })
      });
      const result=await response.json();
      if(!response.ok){
        setError(result.error||'Could not start the discussion.');
        return;
      }
      form.reset();
      setMessage('Your discussion has been posted.');
      router.refresh();
    }catch{
      setError('Could not reach the Forum. Try again.');
    }finally{
      setBusy('');
    }
  }

  async function createReply(event:React.FormEvent<HTMLFormElement>,topicId:string){
    event.preventDefault();
    const form=event.currentTarget;
    setBusy(topicId);
    setError('');
    setMessage('');
    try{
      const response=await fetch(`/api/discussions/${topicId}/replies`,{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({body:String(new FormData(form).get('body')||'')})
      });
      const result=await response.json();
      if(!response.ok){
        setError(result.error||'Could not add your reply.');
        return;
      }
      form.reset();
      setMessage('Your reply has been posted.');
      router.refresh();
    }catch{
      setError('Could not reach the Forum. Try again.');
    }finally{
      setBusy('');
    }
  }

  return <div className="discussion-layout">
    <section className="panel">
      <h2>Start a discussion</h2>
      <form className="discussion-form" onSubmit={createTopic}>
        <label className="field">Topic title
          <input name="title" minLength={3} maxLength={140} required/>
        </label>
        <label className="field">Your message
          <textarea name="body" minLength={2} maxLength={5000} rows={5} required/>
        </label>
        <button className="button-primary" type="submit" disabled={busy!==''}>{busy==='topic'?'Posting…':'Post discussion'}</button>
      </form>
    </section>
    {error&&<p className="form-error" role="alert">{error}</p>}
    {message&&<p className="session-notice" role="status">{message}</p>}
    {topics.length?topics.map(topic=><article className="panel discussion-topic" key={topic.id}>
      <p className="discussion-meta">Started by {topic.authorName} · {formatTime(topic.createdAt,timeZone)}</p>
      <h2>{topic.title}</h2>
      <p className="preview-question-text">{topic.body}</p>
      <section className="discussion-replies" aria-label={`Replies to ${topic.title}`}>
        <h3>Replies ({topic.replies.length})</h3>
        {topic.replies.map(reply=><article className="discussion-reply" key={reply.id}>
          <p className="discussion-meta">{reply.authorName} · {formatTime(reply.createdAt,timeZone)}</p>
          <p className="preview-question-text">{reply.body}</p>
        </article>)}
      </section>
      <form className="discussion-form" onSubmit={event=>createReply(event,topic.id)}>
        <label className="field">Add a reply
          <textarea name="body" minLength={2} maxLength={2000} rows={3} required/>
        </label>
        <button className="button-outline" type="submit" disabled={busy!==''}>{busy===topic.id?'Posting…':'Reply'}</button>
      </form>
    </article>):<section className="empty-state"><h2>No discussions yet</h2><p>Start a conversation and encourage one another in Bible study.</p></section>}
  </div>;
}
