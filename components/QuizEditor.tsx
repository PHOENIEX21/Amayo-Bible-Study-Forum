'use client';

import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {forumTimeToIso} from '@/lib/timezone';
import {parsePastedQuestionList} from '@/lib/quiz-question-import';

type Question={questionText:string;modelAnswer:string;markingScheme:string;maximumMarks:string;markingNotes:string};
type QuizDraft={id:string;title:string;quizType:string;instructions:string;openingAt:string;closingAt:string;resultReleaseAt:string;timezone:string;questions:Question[]};
const emptyQuestion=():Question=>({questionText:'',modelAnswer:'',markingScheme:'',maximumMarks:'10',markingNotes:''});

export default function QuizEditor({initial,settingsOnly=false}:{initial?:QuizDraft;settingsOnly?:boolean}){
  const router=useRouter();
  const [questions,setQuestions]=useState<Question[]>(initial?.questions.length?initial.questions:[emptyQuestion()]);
  const [quizType,setQuizType]=useState(initial?.quizType||'DAILY');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [questionPaste,setQuestionPaste]=useState('');
  const [questionPasteError,setQuestionPasteError]=useState('');
  const [questionPasteSuccess,setQuestionPasteSuccess]=useState('');
  function updateQuestion(index:number,key:keyof Question,value:string){
    setQuestions(current=>current.map((question,i)=>i===index?{...question,[key]:value}:question));
  }
  function importPastedQuestions(){
    setQuestionPasteError('');
    setQuestionPasteSuccess('');
    const result=parsePastedQuestionList(questionPaste);
    if('error' in result){
      setQuestionPasteError(result.error);
      return;
    }
    const hasExistingContent=questions.some(question=>question.questionText.trim()||question.modelAnswer.trim()||question.markingNotes.trim());
    if(hasExistingContent&&!window.confirm('Replace the current questions and their model answers and marking notes?'))return;
    setQuestions(result.questions.map(questionText=>({...emptyQuestion(),questionText})));
    setQuestionPaste('');
    setQuestionPasteSuccess(`${result.questions.length} question${result.questions.length===1?'':'s'} added. Fill in the model answer for each; it will also be used as the marking reference.`);
  }
  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setError('');
    if(!questions.length){setError('Add at least one question, or paste your question list.');setBusy(false);return;}
    const form=new FormData(event.currentTarget);
    try{
      const body={
        title:form.get('title'),
        quizType,
        instructions:form.get('instructions')||undefined,
        timezone:form.get('timezone')||'Africa/Lagos',
        openingAt:forumTimeToIso(String(form.get('openingAt')),String(form.get('timezone')||'Africa/Lagos')),
        closingAt:forumTimeToIso(String(form.get('closingAt')),String(form.get('timezone')||'Africa/Lagos')),
        resultReleaseAt:form.get('resultReleaseAt')?forumTimeToIso(String(form.get('resultReleaseAt')),String(form.get('timezone')||'Africa/Lagos')):undefined,
        questions:(quizType==='DAILY'?questions.slice(0,1):questions).map(question=>({...question,markingScheme:question.markingScheme.trim()||undefined,maximumMarks:Number(question.maximumMarks)}))
      };
      const response=await fetch(initial?`/api/admin/quizzes/${initial.id}`:'/api/admin/quizzes',{
        method:initial?'PATCH':'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify(body)
      });
      const result=await response.json();
      if(!response.ok){setError(result.error||'Could not save this quiz.');setBusy(false);return;}
      const quizId=initial?.id||result.id;
      if(typeof quizId!=='string'||!quizId){setError('The draft was saved, but the Forum did not return its ID. Refresh the quiz list to find it.');setBusy(false);return;}
      router.push(`/admin/quizzes/${quizId}`);
    }catch{
      setError('Could not reach the Forum. Check the dates and your connection.');
      setBusy(false);
    }
  }
  return <form className="quiz-editor" onSubmit={submit}>
    {error&&<p className="form-error" role="alert">{error}</p>}
    <section className="panel"><h2>Quiz details</h2><div className="form-grid">
      <div className="field"><label htmlFor="title">Quiz title</label><input id="title" name="title" defaultValue={initial?.title||''} required minLength={3} maxLength={200}/></div>
      <div className="field"><label htmlFor="quizType">Quiz type</label><select id="quizType" name="quizType" value={quizType} onChange={event=>setQuizType(event.target.value)}><option value="DAILY">Daily</option><option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option><option value="ANNUAL">Annual</option></select></div>
      <div className="field"><label htmlFor="openingAt">Opens</label><input id="openingAt" name="openingAt" type="datetime-local" defaultValue={initial?.openingAt||''} required/></div>
      <div className="field"><label htmlFor="closingAt">Closes</label><input id="closingAt" name="closingAt" type="datetime-local" defaultValue={initial?.closingAt||''} required/></div>
      <div className="field"><label htmlFor="resultReleaseAt">Result release (optional)</label><input id="resultReleaseAt" name="resultReleaseAt" type="datetime-local" defaultValue={initial?.resultReleaseAt||''}/></div>
      <div className="field"><label htmlFor="timezone">Forum timezone</label><input id="timezone" name="timezone" defaultValue={initial?.timezone||'Africa/Lagos'} required maxLength={100}/></div>
    </div><div className="field"><label htmlFor="instructions">Participant instructions</label><textarea id="instructions" name="instructions" defaultValue={initial?.instructions||''} maxLength={10000}/></div></section>
    {!settingsOnly&&quizType==='DAILY'?<section className="panel question-import-panel" aria-labelledby="question-import-heading">
      <div className="question-import-heading"><div><h2 id="question-import-heading">Daily question and examiner answer</h2><p>Set up one daily question and one complete examiner answer. Participants submit their full response in one answer box.</p></div></div>
      {questions.length>1&&<p className="session-notice">Daily quizzes use the first question and answer only. Other questions remain available if you switch back to another quiz type before saving.</p>}
      <fieldset className="question-fieldset question-editor-fieldset">
        <legend>Daily answer key</legend>
        <p className="question-editor-help">Enter the complete question and official answer. Both fields are required and have no character limit.</p>
        <div className="question-editor-grid">
          <label>Question
            <textarea className="question-editor-question" value={questions[0]?.questionText||''} onChange={event=>updateQuestion(0,'questionText',event.target.value)} required rows={7} placeholder="Paste the complete question here."/>
          </label>
          <label>Official answer / answer submission
            <textarea className="question-editor-answer" value={questions[0]?.modelAnswer||''} onChange={event=>updateQuestion(0,'modelAnswer',event.target.value)} required rows={12} placeholder="Paste the complete official answer here."/>
          </label>
        </div>
        <div className="question-editor-settings">
          <label>Maximum marks<input type="number" min="0.01" max="1000" step="0.01" value={questions[0]?.maximumMarks||'10'} onChange={event=>updateQuestion(0,'maximumMarks',event.target.value)} required/></label>
          <label>Marking scheme (optional)<textarea value={questions[0]?.markingScheme||''} onChange={event=>updateQuestion(0,'markingScheme',event.target.value)} rows={4} placeholder="Add a marking scheme only if you need one."/></label>
          <label>Marking notes (optional)<textarea value={questions[0]?.markingNotes||''} onChange={event=>updateQuestion(0,'markingNotes',event.target.value)} maxLength={20000} rows={4}/></label>
        </div>
      </fieldset>
    </section>:!settingsOnly?<section className="panel question-import-panel" aria-labelledby="question-import-heading">
      <div className="question-import-heading"><div><h2 id="question-import-heading">Theory questions <span className="status">{questions.length} / 10</span></h2><p>Paste all your questions here at once: one per line, or number them (for example, “1. Question”). Numbered questions can continue on the next line.</p></div></div>
      <label className="question-import-label" htmlFor="questionPaste">Paste question list</label>
      <textarea id="questionPaste" className="question-import-input" value={questionPaste} onChange={event=>setQuestionPaste(event.target.value)} rows={7} placeholder={'1. First question\n2. Second question\n3. Third question'}/>
      {questionPasteError&&<p className="form-error" role="alert">{questionPasteError}</p>}
      {questionPasteSuccess&&<p className="question-import-success" role="status">{questionPasteSuccess}</p>}
      <div className="question-import-actions"><button type="button" className="button-primary" onClick={importPastedQuestions} disabled={!questionPaste.trim()}>Add pasted questions</button>{questions.length<10&&<button type="button" className="button-outline" onClick={()=>setQuestions(current=>[...current,emptyQuestion()])}>Add one question</button>}</div>
      {questions.length===0?<p className="question-import-empty">No questions added yet. Paste your list above, or add one question to begin.</p>:<div className="question-import-list">
      {questions.map((question,index)=><fieldset className="question-fieldset question-editor-fieldset" key={index}><legend>Question {index+1}</legend>
        <p className="question-editor-help">Question and official answer are required. Both boxes have no character limit.</p>
        <div className="question-editor-grid">
          <label>Question text<textarea className="question-editor-question" value={question.questionText} onChange={event=>updateQuestion(index,'questionText',event.target.value)} required rows={7}/></label>
          <label>Official answer / answer submission<textarea className="question-editor-answer" value={question.modelAnswer} onChange={event=>updateQuestion(index,'modelAnswer',event.target.value)} required rows={12}/></label>
        </div>
        <div className="question-editor-settings">
          <label>Maximum marks<input type="number" min="0.01" max="1000" step="0.01" value={question.maximumMarks} onChange={event=>updateQuestion(index,'maximumMarks',event.target.value)} required/></label>
          <label>Marking scheme (optional)<textarea value={question.markingScheme} onChange={event=>updateQuestion(index,'markingScheme',event.target.value)} rows={4} placeholder="Add a marking scheme only if you need one."/></label>
          <label>Marking notes (optional)<textarea value={question.markingNotes} onChange={event=>updateQuestion(index,'markingNotes',event.target.value)} maxLength={20000} rows={4}/></label>
        </div>
        {questions.length>1&&<button type="button" className="button-outline" onClick={()=>setQuestions(current=>current.filter((_,i)=>i!==index))}>Remove question</button>}
      </fieldset>)}
      </div>}
    </section>:null}
    <div><button className="button-primary" disabled={busy}>{busy?(settingsOnly?'Saving settings…':'Saving draft…'):(settingsOnly?'Save quiz settings':'Save quiz draft')}</button></div>
  </form>;
}
