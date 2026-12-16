'use client';

import Link from 'next/link';
import {useState} from 'react';

type QuizQuestion={id:string;orderIndex:number;questionText:string;maximumMarks:number};

export default function QuizSubmissionForm({quizId,questions}:{quizId:string;questions:QuizQuestion[]}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [submitted,setSubmitted]=useState(false);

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
      setSubmitted(true);
    }catch{
      setError('Could not reach the Forum. Check your connection and try again.');
    }finally{
      setBusy(false);
    }
  }

  if(submitted)return <section className="empty-state" role="status"><h2>Submission received</h2><p>Your answers have been saved. You can only submit once for this quiz. Results will be available after review and the scheduled release time.</p><Link className="button-primary" href="/participant">Back to quizzes</Link></section>;

  return <form className="quiz-editor" onSubmit={submit}>
    {error&&<p className="form-error" role="alert">{error}</p>}
    {questions.map(question=><fieldset className="question-fieldset" key={question.id}>
      <legend>Question {question.orderIndex} · {question.maximumMarks} marks</legend>
      <p className="preview-question-text">{question.questionText}</p>
      <label htmlFor={`answer-${question.id}`}>Your answer
        <textarea id={`answer-${question.id}`} name={`answer-${question.id}`} required maxLength={20000} rows={6}/>
      </label>
    </fieldset>)}
    <p className="session-notice">Answer every question on this page, then submit all your answers together once. Answers cannot be changed after submission.</p>
    <button className="button-primary" type="submit" disabled={busy}>{busy?'Submitting all answers…':'Submit all answers once'}</button>
  </form>;
}
