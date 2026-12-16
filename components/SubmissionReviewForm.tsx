'use client';

import {useRouter} from 'next/navigation';
import {useState} from 'react';

export type ReviewQuestion={
  questionId:string;
  orderIndex:number;
  questionText:string;
  answerText:string;
  modelAnswer:string;
  markingNotes:string|null;
  maximumMarks:number;
  marksAwarded:number|null;
  feedback:string|null;
  aiSuggestedMarks:number|null;
  aiFeedback:string|null;
  aiRationale:string|null;
};

export default function SubmissionReviewForm({submissionId,questions,reviewedAt,aiReviewStatus,aiModel,aiMarkingAvailable,aiProviderDisclosure,aiConsent}:{submissionId:string;questions:ReviewQuestion[];reviewedAt:string|null;aiReviewStatus:string;aiModel:string|null;aiMarkingAvailable:boolean;aiProviderDisclosure:string;aiConsent:boolean}){
  const router=useRouter();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [suggestions,setSuggestions]=useState<Record<string,{suggestedMarks:number;rationale:string;feedback:string;provider:string;model:string}>>({});
  const [suggestionBusy,setSuggestionBusy]=useState('');
  const [suggestionError,setSuggestionError]=useState('');

  async function requestSuggestion(questionId:string){
    if(!window.confirm(`Send this question, participant answer, model answer, and marking guidance to ${aiProviderDisclosure} for an optional marking suggestion? Participant name and email are excluded. Usage-based provider charges may apply. The AI will not enter or save final marks. Continue?`))return;
    setSuggestionBusy(questionId);
    setSuggestionError('');
    try{
      const response=await fetch(`/api/admin/submissions/${submissionId}/suggestions`,{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({questionId,externalProcessingConfirmed:true})
      });
      const result=await response.json();
      if(!response.ok){
        setSuggestionError(result.error||'Could not create an AI suggestion.');
        return;
      }
      setSuggestions(previous=>({...previous,[questionId]:{...result.suggestion,provider:result.provider,model:result.model}}));
    }catch{
      setSuggestionError('Could not reach the Forum. Try again.');
    }finally{
      setSuggestionBusy('');
    }
  }

  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    const form=new FormData(event.currentTarget);
    const answers=questions.map(question=>({
      questionId:question.questionId,
      marksAwarded:Number(form.get(`marks-${question.questionId}`)),
      feedback:String(form.get(`feedback-${question.questionId}`)||'')
    }));
    try{
      const response=await fetch(`/api/admin/submissions/${submissionId}/review`,{
        method:'PATCH',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({answers})
      });
      const result=await response.json();
      if(!response.ok){
        setError(result.error||'Could not save this review.');
        return;
      }
      setMessage(`Review saved: ${Number(result.totalMarks).toLocaleString()} / ${Number(result.maximumMarks).toLocaleString()}. Results follow the scheduled release time.`);
      router.refresh();
    }catch{
      setError('Could not reach the Forum. Try again.');
    }finally{
      setBusy(false);
    }
  }

  return <form className="quiz-editor" onSubmit={submit}>
    {reviewedAt&&<p className="session-notice">This submission already has a completed review. Saving again records a revised review in the audit history.</p>}
    {aiReviewStatus==='COMPLETED'&&<p className="session-notice">AI marked this submission{aiModel?` with ${aiModel}`:''}. The AI marks and rationale are saved and can be used for released standings; you may enter master marks below to override them.</p>}
    {aiReviewStatus==='FAILED'&&<p className="form-error">Automatic AI marking failed. Review every answer manually before the results can be released.</p>}
    {aiReviewStatus==='PENDING'&&<p className="session-notice">AI marking is pending. You can review this submission manually if needed.</p>}
    {aiMarkingAvailable&&!aiConsent&&<p className="session-notice">The participant did not opt in to AI processing. Mark this submission manually.</p>}
    {error&&<p className="form-error" role="alert">{error}</p>}
    {message&&<p className="session-notice" role="status">{message}</p>}
    {suggestionError&&<p className="form-error" role="alert">{suggestionError}</p>}
    {questions.map(question=><fieldset className="question-fieldset" key={question.questionId}>
      <legend>Question {question.orderIndex} · {question.maximumMarks} marks</legend>
      <h3>{question.questionText}</h3>
      <p><b>Participant’s answer</b></p>
      <p className="preview-question-text">{question.answerText}</p>
      <details><summary>Model answer / marking reference</summary><p>{question.modelAnswer}</p>{question.markingNotes&&<p><b>Notes:</b> {question.markingNotes}</p>}</details>
      {question.aiSuggestedMarks!==null&&<div className="session-notice"><b>Saved AI mark: {question.aiSuggestedMarks} / {question.maximumMarks}</b>{question.aiRationale&&<p><b>AI rationale:</b> {question.aiRationale}</p>}{question.aiFeedback&&<p><b>AI feedback:</b> {question.aiFeedback}</p>}</div>}
      {aiMarkingAvailable&&aiConsent&&<button className="button-outline" type="button" disabled={Boolean(suggestionBusy)} onClick={()=>requestSuggestion(question.questionId)}>{suggestionBusy===question.questionId?'Requesting suggestion…':'Get optional AI suggestion'}</button>}
      {suggestions[question.questionId]&&<div className="session-notice" role="status"><b>AI suggestion only — not saved or final ({suggestions[question.questionId].provider}, {suggestions[question.questionId].model}):</b><p>Suggested marks: {suggestions[question.questionId].suggestedMarks} / {question.maximumMarks}</p><p>Rationale: {suggestions[question.questionId].rationale}</p><p>Suggested feedback: {suggestions[question.questionId].feedback}</p><p>Review the answer yourself and enter the final marks and feedback below.</p></div>}
      <label htmlFor={`marks-${question.questionId}`}>Marks awarded (0–{question.maximumMarks})
        <input id={`marks-${question.questionId}`} name={`marks-${question.questionId}`} type="number" min="0" max={question.maximumMarks} step="0.01" defaultValue={question.marksAwarded??''} required/>
      </label>
      <label htmlFor={`feedback-${question.questionId}`}>Feedback for participant (optional)
        <textarea id={`feedback-${question.questionId}`} name={`feedback-${question.questionId}`} maxLength={5000} rows={3} defaultValue={question.feedback||''}/>
      </label>
    </fieldset>)}
    <p className="session-notice">Every answer must be reviewed. Participants can see scores and feedback after the scheduled release time.</p>
    <button className="button-primary" type="submit" disabled={busy}>{busy?'Saving review…':'Save reviewed marks'}</button>
  </form>;
}
