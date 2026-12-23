'use client';

import {useRouter} from 'next/navigation';
import {useEffect,useRef,useState} from 'react';

type Message={role:'user'|'assistant';content:string};
type Conversation={id:string;title:string;created_at:string;updated_at:string};
type ReviewResult={
  reply?:string;
  completed?:number;
  failed?:number;
  pendingAi?:number;
  summary?:{
    summary:string;
    topThree:{entryLabel:string;place:number;explanation:string}[];
  };

  summaryProvider?:string;
  summaryModel?:string;
  leaderboard?:{label:string;score:number;maximum:number}[];
};

const aiConsentSessionKey='amayo-ai-processing-confirmed';

function ChatMessage({message}:{message:Message}){
  const [expanded,setExpanded]=useState(false);
  const isLong=message.content.length>850;
  const shown=!isLong||expanded?message.content:`${message.content.slice(0,850).trimEnd()}…`;
  return <article className={`ai-chat-message ai-chat-${message.role}`}>
    <strong>{message.role==='user'?'You':'AI marking assistant'}</strong>
    <p>{shown}</p>
    {isLong&&<button className="ai-chat-expand" type="button" onClick={()=>setExpanded(current=>!current)}>{expanded?'See less':'See more'}</button>}
  </article>;
}

export default function QuizAiChat({quizId,available,aiProviderDisclosure}:{quizId:string;available:boolean;aiProviderDisclosure:string}){
  const router=useRouter();
  const [messages,setMessages]=useState<Message[]>([]);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [reviewBusy,setReviewBusy]=useState(false);
  const [error,setError]=useState('');
  const [conversationId,setConversationId]=useState<string|null>(null);
  const [conversations,setConversations]=useState<Conversation[]>([]);
  const [workStatus,setWorkStatus]=useState('');
  const [open,setOpen]=useState(false);
  const [maximized,setMaximized]=useState(true);
  const [externalProcessingConfirmed,setExternalProcessingConfirmed]=useState(false);
  const [menuOpen,setMenuOpen]=useState(false);
  const messagesEnd=useRef<HTMLDivElement>(null);
  const messagesContainer=useRef<HTMLDivElement>(null);

  useEffect(()=>{
    try{
      setExternalProcessingConfirmed(sessionStorage.getItem(aiConsentSessionKey)==='true');
    }catch{
      setExternalProcessingConfirmed(false);
    }
  },[]);

  useEffect(()=>{
    let active=true;
    fetch(`/api/admin/quizzes/${quizId}/ai-chat`,{headers:{'Cache-Control':'no-cache'}})
      .then(async response=>{
        const result=await response.json();
        if(!response.ok)throw new Error(result.error||'Could not load AI chat history.');
        if(!active)return;
        setConversations(result.conversations||[]);
        setConversationId(result.conversationId||null);
        setMessages(result.messages||[]);
      })
      .catch(error=>{
        if(!active)return;
        setError(error instanceof Error?error.message:'Could not load AI chat history.');
      })
    return ()=>{
      active=false;
    };
  },[quizId]);

  useEffect(()=>{
    messagesEnd.current?.scrollIntoView({behavior:'smooth',block:'nearest'});
  },[messages,busy,reviewBusy,workStatus]);

  function startNewChat(){
    setMessages([]);
    setMessage('');
    setError('');
    setWorkStatus('');
    setConversationId(null);
    setMenuOpen(false);
  }

  function rememberConversation(id:string,title:string){
    const now=new Date().toISOString();
    setConversations(previous=>{
      const current=previous.find(conversation=>conversation.id===id);
      const updated={id,title:current?.title||title,created_at:current?.created_at||now,updated_at:now};
      return [updated,...previous.filter(conversation=>conversation.id!==id)]
        .sort((a,b)=>b.updated_at.localeCompare(a.updated_at));
    });
  }

  async function loadConversation(id:string){
    setError('');
    setMenuOpen(false);
    try{
      const response=await fetch(`/api/admin/quizzes/${quizId}/ai-chat?conversationId=${id}`,{headers:{'Cache-Control':'no-cache'}});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||'Could not load this chat.');
      setConversationId(result.conversationId);
      setMessages(result.messages||[]);
      setConversations(result.conversations||[]);
    }catch(error){
      setError(error instanceof Error?error.message:'Could not load this chat.');
    }
  }

  async function sendMessage(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    const question=message.trim();
    if(!question||busy||reviewBusy)return;
    if(!externalProcessingConfirmed){
      setError('Confirm external AI processing before sending this message.');
      return;
    }
    if(/\b(mark|score|review)\b/i.test(question)&&/\b(now|all|every|received|submission|submissions)\b/i.test(question)){
      setMessage('');
      await reviewSubmissions(question);
      return;
    }
    setBusy(true);
    setError('');
    setWorkStatus('Reading every participant submission, official answer, and your message...');
    try{
      const response=await fetch(`/api/admin/quizzes/${quizId}/ai-chat`,{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({message:question,conversationId:conversationId||undefined,externalProcessingConfirmed:true})
      });
      const result=await response.json();
      if(!response.ok){
        setError(result.error||'Could not get an AI explanation.');
        setWorkStatus('');
        return;
      }
      const providerLabel=result.provider?`\n\nAnswered by ${result.provider}${result.model?` (${result.model})`:''}.`:'';
      setMessages(previous=>[...previous,{role:'user',content:question},{role:'assistant',content:`${result.reply}${providerLabel}`}]);
      setConversationId(result.conversationId);
      rememberConversation(result.conversationId,question);
      setMessage('');
      setWorkStatus('');
    }catch{
      setError('Could not reach the Forum. Try again.');
    }finally{
      setBusy(false);
    }
  }

  async function reviewSubmissions(prompt='Mark all received submissions with AI.'){
    if(busy||reviewBusy)return;
    if(!externalProcessingConfirmed){
      setError('Confirm external AI processing before starting the AI review.');
      return;
    }
    setReviewBusy(true);
    setError('');
    setWorkStatus('Preparing every submitted answer and official answer...');
    try{
      let completed=0;
      let failed=0;
      let pendingAi=0;
      let finalResult:ReviewResult|null=null;
      for(let run=0;run<10;run+=1){
        const response=await fetch(`/api/admin/quizzes/${quizId}/ai-review`,{
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({externalProcessingConfirmed:true})
        });
        const result=await response.json();
        if(!response.ok){
          setError(result.error||'Could not review the submissions with AI.');
          setWorkStatus('');
          return;
        }
        finalResult=result;
        completed+=Number(result.completed||0);
        failed+=Number(result.failed||0);
        pendingAi=Number(result.pendingAi||0);
        setWorkStatus(pendingAi
          ?`AI marked ${completed} submission${completed===1?'':'s'}; checking ${pendingAi} remaining...`
          :'Saving AI marks and explanations...');
        if(!pendingAi)break;
      }
      let reply=finalResult?.reply||'The AI review has finished.';
      if(completed||failed)reply=`Marked ${completed} submission${completed===1?'':'s'}${failed?`; ${failed} failed`:''}. ${pendingAi?`${pendingAi} remain for another run.`:'No submissions remain in the AI queue.'}`;
      if(finalResult?.summary?.summary)reply+=`\n\n${finalResult.summary.summary}`;
      if(finalResult?.summaryProvider)reply+=`\n\nTop-three explanation by ${finalResult.summaryProvider}${finalResult.summaryModel?` (${finalResult.summaryModel})`:''}.`;
      if(finalResult?.summary?.topThree?.length){
        const explanations=finalResult.summary.topThree.map((entry:{entryLabel:string;place:number;explanation:string})=>{
          const score=finalResult.leaderboard?.find((item:{label:string;score:number;maximum:number})=>item.label===entry.entryLabel);
          const place=entry.place===1?'1st':entry.place===2?'2nd':'3rd';
          return `${place} — ${entry.entryLabel}${score?` (${score.score}/${score.maximum})`:''}\n${entry.explanation}`;
        }).join('\n\n');
        reply+=`\n\nTop three and reasons:\n${explanations}`;
      }
      setMessages(previous=>[
        ...previous,
        {role:'user',content:prompt},
        {role:'assistant',content:reply}
      ]);
      setWorkStatus('');
      const saveResponse=await fetch(`/api/admin/quizzes/${quizId}/ai-chat`,{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          saveOnly:true,
          message:prompt,
          reply,
          conversationId:conversationId||undefined,
          externalProcessingConfirmed:true
        })
      });
      const saved=await saveResponse.json();
      if(!saveResponse.ok)throw new Error(saved.error||'Could not save this chat.');
      setConversationId(saved.conversationId);
      rememberConversation(saved.conversationId,prompt);
      router.refresh();
    }catch{
      setError('Could not reach the Forum. Try again.');
    }finally{
      setReviewBusy(false);
    }
  }

  return <>
    {!open&&<button className="ai-chat-launcher" type="button" onClick={()=>setOpen(true)} aria-haspopup="dialog"><span className="ai-chat-launcher-icon" aria-hidden="true">AI</span><span><strong>AI marking inbox</strong><small>{busy||reviewBusy?'Working…':'Open chat'}</small></span></button>}
    {open&&<section className={`ai-chat-dialog${maximized?' is-maximized':''}`} role="dialog" aria-modal="true" aria-label="AI marking chat">
      <div className="ai-chat-header">
        <div className="ai-chat-header-left">
          <button className="ai-chat-menu-button" type="button" onClick={()=>setMenuOpen(current=>!current)} aria-expanded={menuOpen} aria-label="AI chat menu"><span/><span/><span/></button>
          <h2 className="ai-chat-sr-only" id="quiz-ai-chat-title">AI marking chat</h2>
          {menuOpen&&<div className="ai-chat-menu">
            <button type="button" onClick={startNewChat}>Start a new chat</button>
            <strong>Recent chats</strong>
            {conversations.length?conversations.map(conversation=><button className={conversation.id===conversationId?'is-current':''} type="button" key={conversation.id} onClick={()=>loadConversation(conversation.id)}>{conversation.title}</button>):<small>No saved chats yet</small>}
            <button type="button" onClick={()=>{setMenuOpen(false);setOpen(false)}}>Close chat</button>
          </div>}
        </div>
        <div className="ai-chat-header-actions"><span className={`ai-chat-state${busy||reviewBusy?' is-working':''}`} aria-label={busy||reviewBusy?'AI is working':'AI is ready'}><i aria-hidden="true"/></span><button className="ai-chat-new" type="button" onClick={startNewChat} aria-label="Start a new AI chat"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4l11-11-4-4L4 16v4Zm9-13 4 4"/></svg></button><button className="ai-chat-maximize" type="button" onClick={()=>setMaximized(current=>!current)} aria-label={maximized?'Restore AI chat':'Maximize AI chat'}><svg viewBox="0 0 24 24" aria-hidden="true">{maximized?<path d="M8 3v5H3M16 21v-5h5M8 8 3 3M16 16l5 5"/>:<path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/>}</svg></button><button className="ai-chat-close" type="button" onClick={()=>setOpen(false)} aria-label="Close AI chat">×</button></div>
      </div>
      {!available?<p className="session-notice">AI chat is unavailable until Gemini is configured for an adults-only Forum. The free tier is used when paid Gemini is not enabled.</p>:<>
        <div className="ai-chat-window">
          <div className="ai-chat-messages" aria-live="polite" ref={messagesContainer}>
            {messages.map((item,index)=><ChatMessage message={item} key={`${item.role}-${index}`}/>)}
            {(busy||reviewBusy)&&<article className="ai-chat-message ai-chat-assistant ai-chat-working"><strong>AI marking assistant</strong><p><span className="ai-chat-dots" aria-hidden="true"><i/><i/><i/></span>{workStatus||'Working...'}</p></article>}
            <div ref={messagesEnd}/>
          </div>
          <button className="ai-chat-scroll-top" type="button" onClick={()=>messagesContainer.current?.scrollTo({top:0,behavior:'smooth'})} aria-label="Scroll to top of conversation">↑</button>
          {error&&<p className="form-error ai-chat-error" role="alert">{error}</p>}
          <div className="ai-chat-composer">
            <label className="ai-consent-option ai-chat-consent">
              <input type="checkbox" checked={externalProcessingConfirmed} onChange={event=>{
                const confirmed=event.target.checked;
                setExternalProcessingConfirmed(confirmed);
                try{
                  if(confirmed)sessionStorage.setItem(aiConsentSessionKey,'true');
                  else sessionStorage.removeItem(aiConsentSessionKey);
                }catch{
                  // The consent still applies to this open page when browser storage is unavailable.
                }
              }} required/>
              <span>Send this message and the participant names/answers needed to answer it to {aiProviderDisclosure}. Email addresses are excluded.</span>
            </label>
            <form className="ai-chat-form" onSubmit={sendMessage}>
              <label className="ai-chat-sr-only" htmlFor={`ai-chat-${quizId}`}>Message the AI</label>
              <textarea id={`ai-chat-${quizId}`} value={message} onChange={event=>setMessage(event.target.value)} maxLength={100000} rows={3} required placeholder="Ask a question, paste an answer, or give a marking instruction..."/>
              <button className="button-primary ai-chat-send" type="submit" disabled={busy||reviewBusy||!message.trim()||!externalProcessingConfirmed} aria-label={busy||reviewBusy?'AI is working':'Send to AI'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h14M13 6l6 6-6 6"/></svg></button>
            </form>
          </div>
        </div>
      </>}
    </section>}
  </>;
}
