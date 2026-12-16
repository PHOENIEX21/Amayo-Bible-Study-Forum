'use client';

import {useRouter} from 'next/navigation';
import {useState} from 'react';

type Message={role:'user'|'assistant';content:string};

export default function QuizAiChat({quizId,available,aiProviderDisclosure}:{quizId:string;available:boolean;aiProviderDisclosure:string}){
  const router=useRouter();
  const [messages,setMessages]=useState<Message[]>([]);
  const [message,setMessage]=useState('');
  const [confirmed,setConfirmed]=useState(false);
  const [busy,setBusy]=useState(false);
  const [reviewBusy,setReviewBusy]=useState(false);
  const [error,setError]=useState('');

  async function sendMessage(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    const question=message.trim();
    if(!question||!confirmed||busy||reviewBusy)return;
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
      const providerLabel=result.provider?`\n\nAnswered by ${result.provider}${result.model?` (${result.model})`:''}.`:'';
      setMessages(previous=>[...previous,{role:'user',content:question},{role:'assistant',content:`${result.reply}${providerLabel}`}]);
      setMessage('');
      setConfirmed(false);
    }catch{
      setError('Could not reach the Forum. Try again.');
    }finally{
      setBusy(false);
    }
  }

  async function reviewSubmissions(){
    if(!confirmed||busy||reviewBusy)return;
    setReviewBusy(true);
    setError('');
    try{
      const response=await fetch(`/api/admin/quizzes/${quizId}/ai-review`,{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({externalProcessingConfirmed:true})
      });
      const result=await response.json();
      if(!response.ok){
        setError(result.error||'Could not review the submissions with AI.');
        return;
      }
      let reply=result.reply||'The AI review has finished.';
      if(result.summary?.summary)reply+=`\n\n${result.summary.summary}`;
      if(result.summaryProvider)reply+=`\n\nTop-three explanation by ${result.summaryProvider}${result.summaryModel?` (${result.summaryModel})`:''}.`;
      if(result.summary?.topThree?.length){
        const explanations=result.summary.topThree.map((entry:{entryLabel:string;place:number;explanation:string})=>{
          const score=result.leaderboard?.find((item:{label:string;score:number;maximum:number})=>item.label===entry.entryLabel);
          const place=entry.place===1?'1st':entry.place===2?'2nd':'3rd';
          return `${place} — ${entry.entryLabel}${score?` (${score.score}/${score.maximum})`:''}\n${entry.explanation}`;
        }).join('\n\n');
        reply+=`\n\nTop three and reasons:\n${explanations}`;
      }
      setMessages(previous=>[
        ...previous,
        {role:'user',content:'Review all submitted answers now.'},
        {role:'assistant',content:reply}
      ]);
      setConfirmed(false);
      router.refresh();
    }catch{
      setError('Could not reach the Forum. Try again.');
    }finally{
      setReviewBusy(false);
    }
  }

  return <section className="panel ai-chat-panel" aria-labelledby="daily-ai-chat-title">
    <h2 id="daily-ai-chat-title">Ask the AI about this day’s results</h2>
    <p>Review submitted answers in one action, then ask questions about the saved scores and explanations. The AI receives answers only from participants who opted in to AI marking. Names and emails are never sent.</p>
    {!available?<p className="session-notice">AI chat is unavailable until paid Gemini is enabled for an adults-only Forum. OpenAI can be enabled only as its quota fallback.</p>:<>
      {messages.length>0&&<div className="ai-chat-messages" aria-live="polite">{messages.map((item,index)=><article className={`ai-chat-message ai-chat-${item.role}`} key={`${item.role}-${index}`}><strong>{item.role==='user'?'You':'AI'}</strong><p>{item.content}</p></article>)}</div>}
      {error&&<p className="form-error" role="alert">{error}</p>}
      <label className="ai-consent-option"><input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)}/><span>I confirm this request may send anonymized answers from participants who opted in to AI marking to {aiProviderDisclosure}. Names and emails are excluded; provider usage charges may apply.</span></label>
      <div className="ai-chat-form">
        <button className="button-outline" type="button" disabled={busy||reviewBusy||!confirmed} onClick={reviewSubmissions}>{reviewBusy?'Reviewing submitted answers…':'Review submitted answers now'}</button>
        <p className="session-notice">This reviews up to 30 AI-opted-in submissions immediately. If more remain, click again. Answers without AI consent still need the master’s marks.</p>
      </div>
      <form className="ai-chat-form" onSubmit={sendMessage}>
        <label htmlFor={`ai-chat-${quizId}`}>Your follow-up question</label>
        <textarea id={`ai-chat-${quizId}`} value={message} onChange={event=>setMessage(event.target.value)} maxLength={4000} rows={4} required placeholder="For example: Why did the top answer receive more marks?"/>
        <button className="button-primary" type="submit" disabled={busy||reviewBusy||!confirmed||!message.trim()}>{busy?'Asking AI…':'Ask follow-up'}</button>
      </form>
    </>}
  </section>;
}
