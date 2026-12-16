import Link from 'next/link';
import {requireAdmin} from '@/lib/access';
import {db} from '@/lib/db';
import AiMarkingTestButton from '@/components/AiMarkingTestButton';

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
  total_awarded:string|number;
  total_possible:string|number;
};

export default async function SubmissionQueuePage(){
  await requireAdmin();
  const submissions=await db()<ReviewQueueItem[]>`
    SELECT s.id,s.submitted_at,s.reviewed_at,s.ai_review_status,s.ai_model,u.full_name,u.email,q.title,
      COALESCE((SELECT sum(a.marks_awarded) FROM amayo_quiz_answers a WHERE a.submission_id=s.id),0) AS total_awarded,
      (SELECT sum(x.maximum_marks) FROM amayo_quiz_questions x WHERE x.quiz_id=s.quiz_id AND x.version=s.version) AS total_possible
    FROM amayo_quiz_submissions s
    JOIN amayo_users u ON u.id=s.participant_id
    JOIN amayo_quizzes q ON q.id=s.quiz_id
    ORDER BY s.reviewed_at NULLS FIRST,s.submitted_at ASC
  `;
  return <main className="shell page">
    <header className="page-head"><div><span className="eyebrow" style={{color:'#946e28'}}>Administration</span><h1>Submission review</h1><p>Review every answer against its marking guide. Results are visible to participants only after the release time.</p></div></header>
    <AiMarkingTestButton available={Boolean(process.env.GEMINI_API_KEY?.trim())&&process.env.GEMINI_TEST_ADULTS_ONLY==='true'}/>
    {submissions.length?<section className="quiz-list" aria-label="Quiz submissions">{submissions.map(submission=><article className="quiz-row" key={submission.id}>
      <div><span className={`status ${submission.reviewed_at||submission.ai_review_status==='COMPLETED'?'published':''}`}>{submission.reviewed_at?'MASTER REVIEWED':submission.ai_review_status==='COMPLETED'?'AI MARKED':submission.ai_review_status==='FAILED'?'AI FAILED · NEEDS REVIEW':submission.ai_review_status==='PENDING'?'AI MARKING':'AWAITING REVIEW'}</span><h2>{submission.title}</h2><p>{submission.full_name} · {submission.email} · Submitted {new Date(submission.submitted_at).toLocaleString()}</p>{(submission.reviewed_at||submission.ai_review_status==='COMPLETED')&&<p>Score: {Number(submission.total_awarded).toLocaleString()} / {Number(submission.total_possible).toLocaleString()}{submission.ai_model&&!submission.reviewed_at?` · ${submission.ai_model}`:''}</p>}</div>
      <Link className="button-outline" href={`/admin/submissions/${submission.id}`}>{submission.reviewed_at?'Review marks':submission.ai_review_status==='COMPLETED'?'Check AI marks':'Mark submission'}</Link>
    </article>)}</section>:<section className="empty-state"><h2>No submissions to review</h2><p>Participant submissions will appear here after a quiz is submitted.</p></section>}
  </main>;
}
