import {notFound} from 'next/navigation';
import {requireAdmin} from '@/lib/access';
import {db} from '@/lib/db';
import QuizEditor from '@/components/QuizEditor';
import {isoToForumTime} from '@/lib/timezone';

export default async function EditQuizPage({params}:{params:Promise<{id:string}>}){
  await requireAdmin();
  const {id}=await params;
  const [quiz]=await db()`SELECT * FROM amayo_quizzes WHERE id=${id}::uuid`;
  if(!quiz||quiz.status!=='DRAFT')return notFound();
  const questions=await db()`SELECT * FROM amayo_quiz_questions WHERE quiz_id=${id}::uuid AND version=${quiz.current_version} ORDER BY order_index`;
  return <main className="shell page"><header className="page-head"><div><span className="eyebrow" style={{color:'#946e28'}}>Draft version</span><h1>Edit quiz</h1><p>Each draft edit creates a new preserved version. Published quizzes are locked.</p></div></header>
    <QuizEditor initial={{id,title:quiz.title,quizType:quiz.quiz_type,instructions:quiz.instructions||'',openingAt:isoToForumTime(quiz.opening_at,quiz.timezone),closingAt:isoToForumTime(quiz.closing_at,quiz.timezone),resultReleaseAt:isoToForumTime(quiz.result_release_at,quiz.timezone),timezone:quiz.timezone,questions:questions.map((q:any)=>({questionText:q.question_text,modelAnswer:q.model_answer,maximumMarks:String(q.maximum_marks),markingNotes:q.marking_notes||''}))}}/>
  </main>;
}
