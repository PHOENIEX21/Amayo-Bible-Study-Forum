'use client';

import Link from 'next/link';
import {useState} from 'react';

type QuizQuestion={id:string;orderIndex:number;questionText:string;maximumMarks:number};

export default function QuizSubmissionForm({quizId,quizType,questions,aiMarkingAvailable,aiProviderDisclosure}:{quizId:string;quizType:string;questions:QuizQuestion[];aiMarkingAvailable:boolean;aiProviderDisclosure:string}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [submitted,setSubmitted]=useState(false);
  const [aiConsent,setAiConsent]=useState(false);
  const [submissionMessage,setSubmissionMessage]=useState('');

  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    setBusy(true);
    setError('');
    const form=new FormData(event.currentTarget);
    const answers=questions.map(question=>({questionId:question.id,answerText:String(form.get(`answer-${question.id}`)||'')}));
    try{
      const response=await fetch(`/api/participant/quizzes/${quizId}/submit`,{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({answers,externalProcessingConfirmed:aiConsent})
      });
      const result=await response.json();
      if(!response.ok){
        setError(result.error||'Could not submit your answers.');
        return;
      }
      setSubmissionMessage(result.aiReviewStatus==='COMPLETED'
        ?'Your answer was submitted and AI-marked. The master can review or adjust the marks.'
        :result.aiReviewStatus==='FAILED'
          ?'Your answer was saved, but AI marking could not finish. The master can review it manually.'
          :aiConsent
            ?'Your answer was saved. The master may request AI marking before the quiz closes, or it will be marked automatically after closing; the master can review or adjust the marks.'
            :'Your answer was saved. The master will review it manually.');
      setSubmitted(true);
    }catch{
      setError('Could not reach the Forum. Check your connection and try again.');
    }finally{
      setBusy(false);
    }
  }

  if(submitted)return <section className="empty-state" role="status"><h2>Submission received</h2><p>{submissionMessage} You can submit only once for this quiz. Results will appear after the scheduled release time.</p><Link className="button-primary" href="/participant">Back to quizzes</Link></section>;

  return <form className="quiz-editor" onSubmit={submit}>
    {error&&<p className="form-error" role="alert">{error}</p>}
    {questions.map(question=><fieldset className="question-fieldset" key={question.id}>
      <legend>Question {question.orderIndex} · {question.maximumMarks} marks</legend>
      {question.questionText?<p className="preview-question-text">{question.questionText}</p>:<p className="session-notice">The daily question is shared outside the Forum. Use that question and submit your complete answer here.</p>}
      <label htmlFor={`answer-${question.id}`}>{quizType==='DAILY'?'Your complete answer':'Your answer'}
        <textarea id={`answer-${question.id}`} name={`answer-${question.id}`} required maxLength={100000} rows={quizType==='DAILY'?12:8} placeholder="Write your full answer here. Long answers are supported."/>
      </label>
    </fieldset>)}
    <p className="session-notice">Write your full answer in the box above and submit it once. Answers cannot be changed after submission.</p>
    {aiMarkingAvailable?<label className="ai-consent-option"><input type="checkbox" checked={aiConsent} onChange={event=>setAiConsent(event.target.checked)}/><span><strong>Allow AI marking (optional).</strong> If selected, your answer, the question (if entered), and examiner’s answer/marking guide may be sent to {aiProviderDisclosure} when the master requests a review or automatically after the quiz closes. They may also be used to explain the top-three results to the master. Your name and email are not sent. The master can review or change the marks. If unchecked, the master marks your answer manually.</span></label>:<p className="session-notice">Automatic AI marking is not configured. The master will review your answer manually.</p>}
    <button className="button-primary" type="submit" disabled={busy}>{busy?'Submitting answer…':'Submit answer'}</button>
  </form>;
}
