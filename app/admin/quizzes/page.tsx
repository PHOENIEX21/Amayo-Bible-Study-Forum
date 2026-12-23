import Link from 'next/link';
import {requireAdmin} from '@/lib/access';
import {db} from '@/lib/db';
import {forumDayLabel} from '@/lib/timezone';

export const dynamic='force-dynamic';
export default async function QuizListPage(){
  await requireAdmin();
  const quizzes=await db()`
    SELECT q.*,(SELECT count(*)::int FROM amayo_quiz_questions x WHERE x.quiz_id=q.id AND x.version=q.current_version) AS question_count
    FROM amayo_quizzes q ORDER BY q.updated_at DESC
  `;
  return <main className="shell page">
    <header className="page-head"><div><span className="eyebrow" style={{color:'#946e28'}}>Quiz management</span><h1>Bible study quizzes</h1><p>Create, preview and manage daily, weekly, monthly and annual quizzes.</p></div><Link className="button-primary" href="/admin/quizzes/new">Create quiz</Link></header>
    {quizzes.length?<section className="quiz-list">{quizzes.map((quiz:any)=><article className="quiz-row" key={quiz.id}><div><span className={`status ${String(quiz.status).toLowerCase()}`}>{quiz.status}</span><h2>{quiz.title}</h2><p>{quiz.quiz_type} · {quiz.question_count} questions · Version {quiz.current_version}{quiz.quiz_type==='DAILY'?` · ${forumDayLabel(quiz.closing_at,quiz.timezone)}`:''}</p></div><Link className="button-outline" href={`/admin/quizzes/${quiz.id}`}>Open quiz</Link></article>)}</section>:<section className="empty-state"><h2>No quizzes yet</h2><p>Create a quiz draft to get started. It can be previewed before it is published.</p></section>}
  </main>;
}
