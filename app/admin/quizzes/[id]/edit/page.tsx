import {notFound} from 'next/navigation';
import {requireAdmin} from '@/lib/access';
import {db} from '@/lib/db';
import QuizEditor from '@/components/QuizEditor';
import {isoToForumTime} from '@/lib/timezone';

export default async function EditQuizPage({params}:{params:Promise<{id:string}>}){
  await requireAdmin();
  const {id}=await params;
  const [quiz]=await db()`SELECT * FROM amayo_quizzes WHERE id=${id}::uuid`;
  if(!quiz)return notFound();
  const questions=await db()`SELECT * FROM amayo_quiz_questions WHERE quiz_id=${id}::uuid AND version=${quiz.current_version} ORDER BY order_index`;
  return <main className="shell page"><header className="page-head"><div><span className="eyebrow" style={{color:'#946e28'}}>{quiz.status==='DRAFT'?'Draft version':'Quiz settings'}</span><h1>Edit quiz</h1><p>{quiz.status==='DRAFT'?'Each draft edit creates a new preserved version.':'Published quiz questions and answers remain locked; opening, closing, release and timezone settings can be changed.'}</p></div></header>
    <QuizEditor settingsOnly={quiz.status!=='DRAFT'} initial={{id,title:quiz.title,quizType:quiz.quiz_type,instructions:quiz.instructions||'',openingAt:isoToForumTime(quiz.opening_at,quiz.timezone),closingAt:isoToForumTime(quiz.closing_at,quiz.timezone),resultReleaseAt:isoToForumTime(quiz.result_release_at,quiz.timezone),timezone:quiz.timezone,questions:questions.map((q:any)=>({questionText:q.question_text,modelAnswer:q.model_answer,markingScheme:q.marking_scheme||'',maximumMarks:String(q.maximum_marks),markingNotes:q.marking_notes||''}))}}/>
  </main>;
}
