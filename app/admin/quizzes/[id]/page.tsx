import Link from 'next/link';
import {notFound} from 'next/navigation';
import {requireAdmin} from '@/lib/access';
import {db} from '@/lib/db';
import QuizActions from '@/components/QuizActions';

export const dynamic='force-dynamic';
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
  return <main className="shell page"><header className="page-head"><div><span className={`status ${String(quiz.status).toLowerCase()}`}>{quiz.status}</span><h1>{quiz.title}</h1><p>{quiz.quiz_type} · Version {quiz.current_version} · {questions.length} questions</p></div>{quiz.status==='DRAFT'&&<Link className="button-outline" href={`/admin/quizzes/${id}/edit`}>Edit draft</Link>}</header>
    <QuizActions id={id} status={quiz.status}/>
    <section className="panel"><h2>Quiz preview</h2><p>{quiz.instructions||'No additional instructions.'}</p><div className="profile-grid"><div className="profile-item"><small>Opens</small>{forumDateTime(quiz.opening_at,quiz.timezone)}</div><div className="profile-item"><small>Closes</small>{forumDateTime(quiz.closing_at,quiz.timezone)}</div><div className="profile-item"><small>Results release</small>{forumDateTime(quiz.result_release_at,quiz.timezone)}</div><div className="profile-item"><small>Timezone</small>{quiz.timezone}</div></div>
    {questions.map((question:any)=><article className="preview-question" key={question.id}><span className="eyebrow" style={{color:'#946e28'}}>Question {question.order_index} · {question.maximum_marks} marks</span><h3>{question.question_text}</h3><details><summary>Model answer / marking reference (admin only)</summary><p>{question.model_answer}</p>{question.marking_notes&&<p><b>Notes:</b> {question.marking_notes}</p>}</details></article>)}</section>
  </main>;
}
