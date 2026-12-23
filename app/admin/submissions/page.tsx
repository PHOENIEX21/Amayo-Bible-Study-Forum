import Link from 'next/link';
import {requireAdmin} from '@/lib/access';
import {db} from '@/lib/db';
import AiMarkingTestButton from '@/components/AiMarkingTestButton';
import {forumDayLabel} from '@/lib/timezone';

export const dynamic='force-dynamic';

type ReviewQueueItem={
  id:string;
  submitted_at:Date|string;
  reviewed_at:Date|string|null;
  ai_review_status:string;
  ai_model:string|null;
  full_name:string;
  email:string;
  title:string;
  quiz_id:string;
  quiz_date:string;
  timezone:string;
  total_awarded:string|number;
  total_possible:string|number;
};

export default async function SubmissionQueuePage({searchParams}:{searchParams:Promise<{date?:string}>}){
  await requireAdmin();
  const params=await searchParams;
  const submissions=await db()<ReviewQueueItem[]>`
    SELECT s.id,s.submitted_at,s.reviewed_at,s.ai_review_status,s.ai_model,u.full_name,u.email,q.title,
      q.id AS quiz_id,to_char(s.submitted_at AT TIME ZONE q.timezone,'YYYY-MM-DD') AS quiz_date,q.timezone,
      COALESCE((SELECT sum(a.marks_awarded) FROM amayo_quiz_answers a WHERE a.submission_id=s.id),0) AS total_awarded,
      (SELECT sum(x.maximum_marks) FROM amayo_quiz_questions x WHERE x.quiz_id=s.quiz_id AND x.version=s.version) AS total_possible
    FROM amayo_quiz_submissions s
    JOIN amayo_users u ON u.id=s.participant_id
    JOIN amayo_quizzes q ON q.id=s.quiz_id
    ORDER BY s.reviewed_at NULLS FIRST,s.submitted_at ASC
  `;
  const dateGroups=new Map<string,{quizId:string;title:string;date:string;timezone:string;items:ReviewQueueItem[]}>();
  for(const submission of submissions){
    const key=`${submission.quiz_id}:${submission.quiz_date}`;
    const group=dateGroups.get(key)||{
      quizId:submission.quiz_id,
      title:submission.title,
      date:submission.quiz_date,
      timezone:submission.timezone,
      items:[]
    };
    group.items.push(submission);
    dateGroups.set(key,group);
  }
  const groups=Array.from(dateGroups.values()).sort((a,b)=>b.date.localeCompare(a.date));
  const selectedDate=params.date&&groups.some(group=>group.date===params.date)?params.date:groups[0]?.date;
  const visibleGroups=groups.filter(group=>group.date===selectedDate);
  return <main className="shell page">
    <header className="page-head"><div><span className="eyebrow" style={{color:'#946e28'}}>Administration</span><h1>Submission review</h1><p>Review every answer against its marking guide. Results are visible to participants only after the release time.</p></div></header>
    <AiMarkingTestButton available={Boolean(process.env.GEMINI_API_KEY?.trim())&&process.env.GEMINI_TEST_ADULTS_ONLY==='true'}/>
    {groups.length?<section className="submission-day-list" aria-label="Quiz submissions by day">
      <nav className="submission-date-tabs" aria-label="Submission dates">{groups.map(group=><Link key={group.date} className={group.date===selectedDate?'is-current':''} href={`/admin/submissions?date=${group.date}`}>{forumDayLabel(`${group.date}T12:00:00Z`,group.timezone)}</Link>)}</nav>
      {visibleGroups.map(group=><article className="panel submission-day" key={`${group.quizId}:${group.date}`}>
      <div className="submission-day-head"><div><span className="eyebrow">{forumDayLabel(`${group.date}T12:00:00Z`,group.timezone)}</span><h2>{group.title}</h2><p>{group.items.length} submission{group.items.length===1?'':'s'} received</p></div><a className="button-outline" href={`/api/admin/submissions/pdf?quizId=${group.quizId}&date=${group.date}`} download>Download PDF</a></div>
      <div className="quiz-list">{group.items.map(submission=><article className="quiz-row" key={submission.id}>
      <div><span className={`status ${submission.reviewed_at||submission.ai_review_status==='COMPLETED'?'published':''}`}>{submission.reviewed_at?'MASTER REVIEWED':submission.ai_review_status==='COMPLETED'?'AI MARKED':submission.ai_review_status==='FAILED'?'AI FAILED · NEEDS REVIEW':submission.ai_review_status==='PENDING'?'AI MARKING':'AWAITING REVIEW'}</span><h2>{submission.title}</h2><p>{submission.full_name} · {submission.email} · Submitted {new Date(submission.submitted_at).toLocaleString()}</p>{(submission.reviewed_at||submission.ai_review_status==='COMPLETED')&&<p>Score: {Number(submission.total_awarded).toLocaleString()} / {Number(submission.total_possible).toLocaleString()}{submission.ai_model&&!submission.reviewed_at?` · ${submission.ai_model}`:''}</p>}</div>
      <Link className="button-outline" href={`/admin/submissions/${submission.id}`}>{submission.reviewed_at?'Review marks':submission.ai_review_status==='COMPLETED'?'Check AI marks':'Mark submission'}</Link>
      </article>)}</div>
      </article>)}</section>:<section className="empty-state"><h2>No submissions to review</h2><p>Participant submissions will appear here after a quiz is submitted.</p></section>}
  </main>;
}
