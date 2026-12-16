import Link from 'next/link';
import {notFound} from 'next/navigation';
import {requireAdmin} from '@/lib/access';
import {db} from '@/lib/db';
import QuizActions from '@/components/QuizActions';
import QuizAiChat from '@/components/QuizAiChat';
import {getAiProviderDisclosure,isAiProviderAvailable} from '@/lib/ai-marking';

export const dynamic='force-dynamic';
type StoredSummary={
  summary:string;
  topThree:{submissionId:string;entryLabel:string;place:number;explanation:string}[];
};
function forumDateTime(value:Date|string|null,timeZone:string){
  if(!value)return 'Not scheduled';
  return new Intl.DateTimeFormat('en-NG',{dateStyle:'medium',timeStyle:'short',timeZone}).format(new Date(value));
}
export default async function QuizDetailPage({params}:{params:Promise<{id:string}>}){
  await requireAdmin();
  const {id}=await params;
  const [quiz]=await db()`SELECT * FROM amayo_quizzes WHERE id=${id}::uuid`;
  if(!quiz)return notFound();
  const questions=await db()`SELECT * FROM amayo_quiz_questions WHERE quiz_id=${id}::uuid AND version=${quiz.current_version} ORDER BY order_index`;
  const [aiSummary]=quiz.quiz_type==='DAILY'?await db()<{
    status:string;summary:StoredSummary|null;error:string|null;model:string|null
  }[]>`
    SELECT status,summary,error,model FROM amayo_quiz_ai_summaries
    WHERE quiz_id=${id}::uuid AND version=${quiz.current_version}
  `:[];
  return <main className="shell page"><header className="page-head"><div><span className={`status ${String(quiz.status).toLowerCase()}`}>{quiz.status}</span><h1>{quiz.title}</h1><p>{quiz.quiz_type} · Version {quiz.current_version} · {questions.length} question{questions.length===1?'':'s'}</p></div>{quiz.status==='DRAFT'&&<Link className="button-outline" href={`/admin/quizzes/${id}/edit`}>Edit draft</Link>}</header>
    <QuizActions id={id} status={quiz.status}/>
    <section className="panel"><h2>Quiz preview</h2><p>{quiz.instructions||'No additional instructions.'}</p><div className="profile-grid"><div className="profile-item"><small>Opens</small>{forumDateTime(quiz.opening_at,quiz.timezone)}</div><div className="profile-item"><small>Closes</small>{forumDateTime(quiz.closing_at,quiz.timezone)}</div><div className="profile-item"><small>Results release</small>{forumDateTime(quiz.result_release_at,quiz.timezone)}</div><div className="profile-item"><small>Timezone</small>{quiz.timezone}</div></div>
    {questions.map((question:any)=><article className="preview-question" key={question.id}><span className="eyebrow" style={{color:'#946e28'}}>Question {question.order_index} · {question.maximum_marks} marks</span><h3>{question.question_text||'Question shared outside the Forum'}</h3><details><summary>Examiner answer / marking reference (admin only)</summary><p className="preview-question-text">{question.model_answer}</p>{question.marking_notes&&<p><b>Notes:</b> {question.marking_notes}</p>}</details></article>)}</section>
    {quiz.quiz_type==='DAILY'&&aiSummary?.summary&&<section className="panel ai-summary-panel" aria-labelledby="daily-ai-summary-title">
      <h2 id="daily-ai-summary-title">AI top-three review</h2><p>{aiSummary.summary.summary}</p>{aiSummary.model&&<p className="eyebrow">Explanation by {aiSummary.model}</p>}
      <ol className="ai-summary-list">{aiSummary.summary.topThree.map(entry=><li key={entry.submissionId}>
        <div><h3>{entry.place===1?'1st':entry.place===2?'2nd':'3rd'} place · {entry.entryLabel}</h3><p>{entry.explanation}</p></div>
        <Link className="button-outline" href={`/admin/submissions/${entry.submissionId}`}>Review submission</Link>
      </li>)}</ol>
    </section>}
    {quiz.quiz_type==='DAILY'&&aiSummary?.status==='FAILED'&&<p className="session-notice">The automatic top-three explanation could not be completed after its retries. Review the submissions and marks; you can still ask the AI follow-up questions below.</p>}
    {quiz.quiz_type==='DAILY'&&<QuizAiChat quizId={quiz.id} available={isAiProviderAvailable()} aiProviderDisclosure={getAiProviderDisclosure()}/>}
  </main>;
}
