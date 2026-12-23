import Link from 'next/link';
import {redirect} from 'next/navigation';
import {getSession} from '@/lib/auth';
import {db} from '@/lib/db';
import {forumDayLabel} from '@/lib/timezone';
import {formatParticipantText} from '@/lib/readable-text';

export const dynamic='force-dynamic';

type ParticipantQuiz={
  id:string;
  title:string;
  quiz_type:string;
  submission_id:string|null;
  opening_at:Date|string;
  closing_at:Date|string;
  timezone:string;
  is_upcoming:boolean;
  is_open:boolean;
  submitted_at:Date|string|null;
  reviewed_at:Date|string|null;
  is_review_complete:boolean;
  results_release_at:Date|string;
  is_result_released:boolean;
};

function forumDateTime(value:Date|string,timeZone:string){
  return new Intl.DateTimeFormat('en-NG',{dateStyle:'medium',timeStyle:'short',timeZone}).format(new Date(value));
}

export default async function ParticipantHome(){
  const session=await getSession();
  if(!session)redirect('/login');
  const quizzes=await db()<ParticipantQuiz[]>`
    SELECT q.id,q.title,q.quiz_type,q.opening_at,q.closing_at,q.timezone,
      (q.opening_at>now()) AS is_upcoming,
      (q.opening_at<=now() AND q.closing_at>now()) AS is_open,
      s.id AS submission_id,s.submitted_at,s.reviewed_at,
      COALESCE(s.reviewed_at IS NOT NULL,false) AS is_review_complete,
      COALESCE(q.result_release_at,q.closing_at) AS results_release_at,
      (s.reviewed_at IS NOT NULL
        AND COALESCE(q.result_release_at,q.closing_at)<=now()) AS is_result_released
    FROM amayo_quizzes q
    LEFT JOIN amayo_quiz_submissions s
      ON s.quiz_id=q.id AND s.participant_id=${session.userId}
    WHERE q.status IN ('PUBLISHED','CLOSED')
      AND ((q.status='PUBLISHED' AND q.closing_at>now()) OR s.id IS NOT NULL)
    ORDER BY CASE WHEN s.id IS NOT NULL THEN 2 WHEN q.opening_at>now() THEN 0 ELSE 1 END,
      q.opening_at ASC
  `;
  const openCount=quizzes.filter(quiz=>quiz.is_open&&!quiz.submitted_at).length;
  const waitingCount=quizzes.filter(quiz=>quiz.submitted_at&&!quiz.is_result_released).length;
  const resultsCount=quizzes.filter(quiz=>quiz.is_result_released).length;
  return <main className="shell page">
    <header className="page-head"><div><span className="eyebrow" style={{color:'#946e28'}}>{session.role==='ADMIN'?'Administrator participation':'Participant space'}</span><h1>Welcome, {session.name}.</h1><p>{session.role==='ADMIN'?'Take published quizzes once with this account; your administration tools remain available in the menu.':'Take part in published Bible study quizzes and review your submissions.'}</p></div></header>
    <section className="participant-summary" aria-label="Quiz activity summary">
      <article><strong>{openCount}</strong><span>Open to take</span></article>
      <article><strong>{waitingCount}</strong><span>Waiting for results</span></article>
      <article><strong>{resultsCount}</strong><span>Results ready</span></article>
    </section>
    {quizzes.length?<section className="quiz-list" aria-label="Your quizzes">{quizzes.map(quiz=>{
      const state=quiz.submitted_at?(quiz.is_result_released?'RESULTS':quiz.is_review_complete?'MARKED':'SUBMITTED'):quiz.is_upcoming?'UPCOMING':quiz.is_open?'OPEN':'CLOSED';
      return <article className="quiz-row" key={quiz.id}>
        <div><span className={`status ${state.toLowerCase()}`}>{state}</span><h2>{formatParticipantText(quiz.title)}</h2><p>{quiz.quiz_type}{quiz.quiz_type==='DAILY'?` · ${forumDayLabel(quiz.closing_at,quiz.timezone)}`:''} · Opens {forumDateTime(quiz.opening_at,quiz.timezone)} · Closes {forumDateTime(quiz.closing_at,quiz.timezone)}</p>
          {quiz.submitted_at&&!quiz.is_review_complete&&<p>Submitted {forumDateTime(quiz.submitted_at,quiz.timezone)}. Your answer is awaiting master review.</p>}
          {quiz.submitted_at&&quiz.is_review_complete&&!quiz.is_result_released&&<p>Your answer has been marked. Results are scheduled for {forumDateTime(quiz.results_release_at,quiz.timezone)} ({quiz.timezone}).</p>}
          {quiz.is_result_released&&<p>Your reviewed score and final standings are ready.</p>}
          {!quiz.submitted_at&&quiz.is_upcoming&&<p>This quiz is not open yet.</p>}
          {!quiz.submitted_at&&!quiz.is_upcoming&&!quiz.is_open&&<p>The submission window has closed.</p>}
        </div>
        {quiz.is_result_released&&<Link className="button-primary" href={`/participant/results/${quiz.submission_id}`}>View score & standings</Link>}
        {!quiz.submitted_at&&quiz.is_open&&<Link className="button-primary" href={`/participant/quizzes/${quiz.id}`}>Submit your answer</Link>}
      </article>;
    })}</section>:<section className="empty-state"><h2>No published quizzes to show yet</h2><p>An administrator must save and publish a quiz before participants can see it. Once published, upcoming quizzes appear here, and a “Submit your answer” button is available during the scheduled opening and closing times. Draft quizzes are visible only to administrators.</p></section>}
    <section className="panel leaderboard-link-panel"><h2>Daily consistency</h2><p>See released daily winners, scores and participation standings across the Forum.</p><Link className="button-outline" href="/participant/leaderboard">View daily leaderboard</Link></section>
  </main>;
}
