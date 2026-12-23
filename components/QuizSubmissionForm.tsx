'use client';

import Link from 'next/link';
import {useState} from 'react';
import {formatParticipantText} from '@/lib/readable-text';

type QuizQuestion={id:string;orderIndex:number;questionText:string;maximumMarks:number};

export default function QuizSubmissionForm({quizId,quizType,questions}:{quizId:string;quizType:string;questions:QuizQuestion[]}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [submitted,setSubmitted]=useState(false);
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
        body:JSON.stringify({answers})
      });
      const result=await response.json();
      if(!response.ok){
        setError(result.error||'Could not submit your answers.');
        return;
      }
      setSubmissionMessage('Your answer was saved. The quiz master will review it.');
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
      {question.questionText?<p className="preview-question-text">{formatParticipantText(question.questionText)}</p>:<p className="session-notice">The daily question is shared outside the Forum. Use that question and submit your complete answer here.</p>}
      <label htmlFor={`answer-${question.id}`}>{quizType==='DAILY'?'Your complete answer':'Your answer'}
        <textarea id={`answer-${question.id}`} name={`answer-${question.id}`} required rows={quizType==='DAILY'?12:8} placeholder="Write your full answer here. There is no character limit."/>
      </label>
    </fieldset>)}
    <p className="session-notice">Write your full answer in the box above and submit it once. Answers cannot be changed after submission.</p>
    <button className="button-primary" type="submit" disabled={busy}>{busy?'Submitting answer…':'Submit answer'}</button>
  </form>;
}
