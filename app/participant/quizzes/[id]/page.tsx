import Link from 'next/link';
import {notFound,redirect} from 'next/navigation';
import {z} from 'zod';
import {getSession} from '@/lib/auth';
import {db} from '@/lib/db';
import QuizSubmissionForm from '@/components/QuizSubmissionForm';
import {forumDayLabel} from '@/lib/timezone';
import {formatParticipantText} from '@/lib/readable-text';

export const dynamic='force-dynamic';

type RouteContext={params:Promise<{id:string}>};
type ParticipantQuestion={
  id:string;
  order_index:number;
  question_text:string;
  maximum_marks:string|number;
};

function forumDateTime(value:Date|string,timeZone:string){
  return new Intl.DateTimeFormat('en-NG',{dateStyle:'medium',timeStyle:'short',timeZone}).format(new Date(value));
}

export default async function ParticipantQuizPage({params}:RouteContext){
  const session=await getSession();
  if(!session)redirect('/login');
  const {id}=await params;
  if(!z.string().uuid().safeParse(id).success)notFound();
  const [quiz]=await db()`
    SELECT id,title,quiz_type,instructions,timezone,opening_at,closing_at,
      (opening_at<=now() AND closing_at>now()) AS is_open,
      (opening_at>now()) AS is_upcoming
    FROM amayo_quizzes
    WHERE id=${id}::uuid AND status='PUBLISHED'
  `;
  if(!quiz)notFound();
  const [submission]=await db()`
    SELECT submitted_at FROM amayo_quiz_submissions
    WHERE quiz_id=${id}::uuid AND participant_id=${session.userId}
  `;
  if(submission){
    return <main className="shell page"><header className="page-head"><div><span className="eyebrow" style={{color:'#946e28'}}>Quiz submission</span><h1>{quiz.title}</h1></div><Link className="button-outline" href="/participant">Back to quizzes</Link></header><section className="empty-state"><h2>Submission received</h2><p>Your answers were submitted {forumDateTime(submission.submitted_at,quiz.timezone)}. You can submit only once for this quiz. Your answers will be reviewed, and results will appear after the scheduled release time.</p></section></main>;
  }
  if(!quiz.is_open){
    return <main className="shell page"><header className="page-head"><div><span className="eyebrow" style={{color:'#946e28'}}>Quiz participation</span><h1>{quiz.title}</h1></div><Link className="button-outline" href="/participant">Back to quizzes</Link></header><section className="empty-state"><h2>{quiz.is_upcoming?'This quiz is not open yet':'The submission window has closed'}</h2><p>Opens {forumDateTime(quiz.opening_at,quiz.timezone)} · Closes {forumDateTime(quiz.closing_at,quiz.timezone)} ({quiz.timezone}).</p></section></main>;
  }
  const questions=await db()<ParticipantQuestion[]>`
    SELECT id,order_index,question_text,maximum_marks
    FROM amayo_quiz_questions
    WHERE quiz_id=${id}::uuid AND version=(SELECT current_version FROM amayo_quizzes WHERE id=${id}::uuid)
    ORDER BY order_index
  `;
  if(!questions.length)notFound();
  return <main className="shell page">
    <header className="page-head"><div><span className="eyebrow" style={{color:'#946e28'}}>Quiz participation</span><h1>{formatParticipantText(quiz.title)}</h1><p>{quiz.quiz_type==='DAILY'?`${forumDayLabel(quiz.closing_at,quiz.timezone)} · `:''}Closes {forumDateTime(quiz.closing_at,quiz.timezone)} ({quiz.timezone}).</p></div><Link className="button-outline" href="/participant">Back to quizzes</Link></header>
    {quiz.instructions&&<section className="panel"><h2>Instructions</h2><p>{formatParticipantText(quiz.instructions)}</p></section>}
    <QuizSubmissionForm quizId={quiz.id} quizType={quiz.quiz_type} questions={questions.map(question=>({id:question.id,orderIndex:question.order_index,questionText:question.question_text,maximumMarks:Number(question.maximum_marks)}))}/>
  </main>;
}
