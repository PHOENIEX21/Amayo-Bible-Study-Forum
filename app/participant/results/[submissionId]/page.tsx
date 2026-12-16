import Link from 'next/link';
import {notFound,redirect} from 'next/navigation';
import {z} from 'zod';
import {getSession} from '@/lib/auth';
import {db} from '@/lib/db';
import {formatPublicName} from '@/lib/participation';

export const dynamic='force-dynamic';

type RouteContext={params:Promise<{submissionId:string}>};
type ResultRow={
  id:string;
  quiz_id:string;
  title:string;
  timezone:string;
  submitted_at:Date|string;
  reviewed_at:Date|string|null;
  ai_review_status:string;
  release_at:Date|string;
  is_available:boolean;
};
type AnswerResult={
  question_id:string;
  order_index:number;
  question_text:string;
  answer_text:string;
  maximum_marks:string|number;
  marks_awarded:string|number;
  feedback:string|null;
};
type ReviewProgress={submission_count:number;reviewed_count:number};
type Standing={
  submission_id:string;
  full_name:string;
  total_marks:string|number;
  maximum_marks:string|number;
  place:number;
};

function forumDateTime(value:Date|string,timeZone:string){
  return new Intl.DateTimeFormat('en-NG',{dateStyle:'medium',timeStyle:'short',timeZone}).format(new Date(value));
}

function formatMarks(value:number){
  return value.toLocaleString('en-NG',{maximumFractionDigits:2});
}

export default async function ParticipantResultPage({params}:RouteContext){
  const session=await getSession();
  if(!session)redirect('/login');
  const {submissionId}=await params;
  if(!z.string().uuid().safeParse(submissionId).success)notFound();
  const [result]=await db()<ResultRow[]>`
    SELECT s.id,s.quiz_id,q.title,q.timezone,s.submitted_at,s.reviewed_at,s.ai_review_status,
      COALESCE(q.result_release_at,q.closing_at) AS release_at,
      ((s.reviewed_at IS NOT NULL OR s.ai_review_status='COMPLETED')
        AND COALESCE(q.result_release_at,q.closing_at)<=now()) AS is_available
    FROM amayo_quiz_submissions s
    JOIN amayo_quizzes q ON q.id=s.quiz_id
    WHERE s.id=${submissionId}::uuid AND s.participant_id=${session.userId}
  `;
  if(!result)notFound();
  if(!result.is_available){
    const marked=Boolean(result.reviewed_at||result.ai_review_status==='COMPLETED');
    return <main className="shell page"><header className="page-head"><div><span className="eyebrow" style={{color:'#946e28'}}>Quiz results</span><h1>{result.title}</h1></div><Link className="button-outline" href="/participant">Back to quizzes</Link></header><section className="empty-state"><h2>{marked?'Results are not released yet':'Your submission is awaiting review'}</h2><p>{marked?`Results are scheduled for ${forumDateTime(result.release_at,result.timezone)} (${result.timezone}).`:'Your answer has been received. Results will appear here after AI or master review and the scheduled release time.'}</p></section></main>;
  }
  const answers=await db()<AnswerResult[]>`
    SELECT a.question_id,a.answer_text,a.feedback,a.marks_awarded,
      q.order_index,q.question_text,q.maximum_marks
    FROM amayo_quiz_answers a
    JOIN amayo_quiz_questions q
      ON q.quiz_id=a.quiz_id AND q.version=a.version AND q.id=a.question_id
    WHERE a.submission_id=${submissionId}::uuid
    ORDER BY q.order_index
  `;
  const totalMarks=answers.reduce((total,answer)=>total+Number(answer.marks_awarded),0);
  const maximumMarks=answers.reduce((total,answer)=>total+Number(answer.maximum_marks),0);
  const [reviewProgress]=await db()<ReviewProgress[]>`
    SELECT COUNT(*)::int AS submission_count,
      COUNT(*) FILTER(WHERE reviewed_at IS NOT NULL OR ai_review_status='COMPLETED')::int AS reviewed_count
    FROM amayo_quiz_submissions WHERE quiz_id=${result.quiz_id}::uuid
  `;
  const finalStandingsReady=reviewProgress.submission_count>0&&reviewProgress.reviewed_count===reviewProgress.submission_count;
  const standings=finalStandingsReady?await db()<Standing[]>`
    WITH scores AS (
      SELECT s.id AS submission_id,u.full_name,
        COALESCE(SUM(a.marks_awarded),0)::numeric AS total_marks,
        COALESCE(SUM(x.maximum_marks),0)::numeric AS maximum_marks
      FROM amayo_quiz_submissions s
      JOIN amayo_users u ON u.id=s.participant_id
      JOIN amayo_quiz_answers a ON a.submission_id=s.id
      JOIN amayo_quiz_questions x
        ON x.quiz_id=a.quiz_id AND x.version=a.version AND x.id=a.question_id
      JOIN amayo_quizzes q ON q.id=s.quiz_id
      WHERE s.quiz_id=${result.quiz_id}::uuid
        AND (s.reviewed_at IS NOT NULL OR s.ai_review_status='COMPLETED')
        AND COALESCE(q.result_release_at,q.closing_at)<=now()
      GROUP BY s.id,u.full_name
    ), ranked AS (
      SELECT *,RANK() OVER(ORDER BY total_marks DESC) AS place
      FROM scores
    )
    SELECT submission_id,full_name,total_marks,maximum_marks,place::int AS place
    FROM ranked ORDER BY place,full_name
  `:[];
  const currentStanding=standings.find(standing=>standing.submission_id===result.id);
  const winnerCount=standings.filter(standing=>standing.place===1).length;
  return <main className="shell page">
    <header className="page-head"><div><span className="eyebrow" style={{color:'#946e28'}}>Quiz results</span><h1>{result.title}</h1><p>Submitted {forumDateTime(result.submitted_at,result.timezone)} · Released {forumDateTime(result.release_at,result.timezone)}</p></div><Link className="button-outline" href="/participant">Back to quizzes</Link></header>
    <section className="panel result-summary"><h2>Your score</h2><p><strong>{formatMarks(totalMarks)} / {formatMarks(maximumMarks)}</strong></p>{finalStandingsReady&&currentStanding&&<p className="result-rank">Your final position: #{currentStanding.place} of {standings.length}</p>}</section>
    {finalStandingsReady?    <section className="panel result-leaderboard" aria-labelledby="leaderboard-title">
      <div className="leaderboard-heading"><div><h2 id="leaderboard-title">Final standings</h2><p>All {standings.length} submissions have been marked and released.</p></div><span className="status published">{winnerCount>1?'JOINT WINNERS':'WINNER CONFIRMED'}</span></div>
      <ol className="leaderboard-list">{standings.map(standing=><li className={`leaderboard-entry${standing.place===1?' is-winner':''}`} key={standing.submission_id}>
        <span className="leaderboard-place">{standing.place===1?(winnerCount>1?'Joint winner':'Winner'):`#${standing.place}`}</span>
        <span className="leaderboard-name">{formatPublicName(standing.full_name)}</span>
        <strong>{formatMarks(Number(standing.total_marks))} / {formatMarks(Number(standing.maximum_marks))}</strong>
      </li>)}</ol>
    </section>:<section className="empty-state"><h2>Final standings are being prepared</h2><p>{reviewProgress.submission_count-reviewProgress.reviewed_count} submission{reviewProgress.submission_count-reviewProgress.reviewed_count===1?' is':'s are'} still awaiting marking. Your score is ready, but the winner will be confirmed after every submission is marked and results are released.</p></section>}
    <section className="quiz-editor" aria-label="Reviewed answers">{answers.map(answer=><article className="question-fieldset" key={answer.question_id}>
      <span className="eyebrow" style={{color:'#946e28'}}>Question {answer.order_index}</span><h2>{answer.question_text}</h2>
      <p><b>Your answer</b></p><p className="preview-question-text">{answer.answer_text}</p>
      <p><b>Score:</b> {formatMarks(Number(answer.marks_awarded))} / {formatMarks(Number(answer.maximum_marks))}</p>
      {answer.feedback&&<p><b>Feedback:</b> {answer.feedback}</p>}
    </article>)}</section>
  </main>;
}
