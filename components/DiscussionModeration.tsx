'use client';

import {useRouter} from 'next/navigation';
import {useState} from 'react';
import type {DiscussionTopic} from '@/components/DiscussionBoard';

type ModeratedReply=DiscussionTopic['replies'][number]&{status:'VISIBLE'|'HIDDEN'};
type ModeratedTopic=Omit<DiscussionTopic,'replies'>&{status:'VISIBLE'|'HIDDEN';replies:ModeratedReply[]};

function formatTime(value:string,timeZone:string){
  return new Intl.DateTimeFormat('en-NG',{dateStyle:'medium',timeStyle:'short',timeZone}).format(new Date(value));
}

export default function DiscussionModeration({topics,timeZone}:{topics:ModeratedTopic[];timeZone:string}){
  const router=useRouter();
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');

  async function setStatus(id:string,targetType:'topic'|'reply',status:'VISIBLE'|'HIDDEN'){
    if(status==='HIDDEN'&&!window.confirm('Hide this content from Forum members? It can be restored later.'))return;
    const key=`${targetType}:${id}`;
    setBusy(key);
    setError('');
    try{
      const response=await fetch(`/api/admin/discussions/${id}`,{
        method:'PATCH',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({targetType,status})
      });
      const result=await response.json();
      if(!response.ok){
        setError(result.error||'Could not update this content.');
        return;
      }
      router.refresh();
    }catch{
      setError('Could not reach the Forum. Try again.');
    }finally{
      setBusy('');
    }
  }

  return <div className="discussion-layout">
    {error&&<p className="form-error" role="alert">{error}</p>}
    {topics.length?topics.map(topic=><article className="panel discussion-topic" key={topic.id}>
      <p className="discussion-meta">{topic.authorName} · {formatTime(topic.createdAt,timeZone)}</p>
      <span className={`status ${topic.status==='VISIBLE'?'published':'hidden'}`}>{topic.status}</span>
      <h2>{topic.title}</h2>
      <p className="preview-question-text">{topic.body}</p>
      <button className="button-outline" type="button" disabled={busy!==''} onClick={()=>setStatus(topic.id,'topic',topic.status==='VISIBLE'?'HIDDEN':'VISIBLE')}>{busy===`topic:${topic.id}`?'Saving…':topic.status==='VISIBLE'?'Hide topic':'Restore topic'}</button>
      {topic.replies.map(reply=><article className="discussion-reply" key={reply.id}>
        <p className="discussion-meta">{reply.authorName} · {formatTime(reply.createdAt,timeZone)}</p>
        <span className={`status ${reply.status==='VISIBLE'?'published':'hidden'}`}>{reply.status}</span>
        <p className="preview-question-text">{reply.body}</p>
        <button className="button-outline" type="button" disabled={busy!==''} onClick={()=>setStatus(reply.id,'reply',reply.status==='VISIBLE'?'HIDDEN':'VISIBLE')}>{busy===`reply:${reply.id}`?'Saving…':reply.status==='VISIBLE'?'Hide reply':'Restore reply'}</button>
      </article>)}
    </article>):<section className="empty-state"><h2>No discussions to moderate</h2></section>}
  </div>;
}
