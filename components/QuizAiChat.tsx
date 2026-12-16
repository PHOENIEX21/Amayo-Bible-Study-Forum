'use client';

import {useState} from 'react';

type Message={role:'user'|'assistant';content:string};

export default function QuizAiChat({quizId,available}:{quizId:string;available:boolean}){
  const [messages,setMessages]=useState<Message[]>([]);
  const [message,setMessage]=useState('');
  const [confirmed,setConfirmed]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');

  async function sendMessage(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    const question=message.trim();
    if(!question||!confirmed||busy)return;
    setBusy(true);
    setError('');
    try{
      const response=await fetch(`/api/admin/quizzes/${quizId}/ai-chat`,{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({message:question,history:messages.slice(-12),externalProcessingConfirmed:true})
      });
      const result=await response.json();
      if(!response.ok){
        setError(result.error||'Could not get an AI explanation.');
        return;
      }
      setMessages(previous=>[...previous,{role:'user',content:question},{role:'assistant',content:result.reply}]);
      setMessage('');
    }catch{
      setError('Could not reach the Forum. Try again.');
    }finally{
      setBusy(false);
    }
  }

  return <section className="panel ai-chat-panel" aria-labelledby="daily-ai-chat-title">
    <h2 id="daily-ai-chat-title">Ask the AI about this day’s results</h2>
    <p>Ask how the top three were ranked or request a clarification of the saved explanations. The AI receives anonymous scores and rationales, plus answers only from participants who opted in to AI marking. Names and emails are never sent.</p>
    {!available?<p className="session-notice">AI chat is unavailable until OPENAI_API_KEY is configured on the server.</p>:<>
      {messages.length>0&&<div className="ai-chat-messages" aria-live="polite">{messages.map((item,index)=><article className={`ai-chat-message ai-chat-${item.role}`} key={`${item.role}-${index}`}><strong>{item.role==='user'?'You':'AI'}</strong><p>{item.content}</p></article>)}</div>}
      {error&&<p className="form-error" role="alert">{error}</p>}
      <form className="ai-chat-form" onSubmit={sendMessage}>
        <label htmlFor={`ai-chat-${quizId}`}>Your follow-up question</label>
        <textarea id={`ai-chat-${quizId}`} value={message} onChange={event=>setMessage(event.target.value)} maxLength={4000} rows={4} required placeholder="For example: Why did the top answer receive more marks?"/>
        <label className="ai-consent-option"><input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)}/><span>I understand my message and, where a participant consented to AI marking, their anonymized answer may be sent to OpenAI to explain the results. API usage charges may apply.</span></label>
        <button className="button-primary" type="submit" disabled={busy||!confirmed||!message.trim()}>{busy?'Asking AI…':'Ask follow-up'}</button>
      </form>
    </>}
  </section>;
}
