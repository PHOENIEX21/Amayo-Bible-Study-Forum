import Link from 'next/link';
import {notFound} from 'next/navigation';
import {z} from 'zod';
import {requireAdmin} from '@/lib/access';
import {db} from '@/lib/db';
import SubmissionReviewForm,{type ReviewQuestion} from '@/components/SubmissionReviewForm';
import {getAiProviderDisclosure,isAiProviderAvailable} from '@/lib/ai-marking';

export const dynamic='force-dynamic';

type RouteContext={params:Promise<{id:string}>};
type SubmissionRow={
  id:string;
  title:string;
  full_name:string;
  email:string;
  ai_consent_at:Date|string|null;
  submitted_at:Date|string;
  reviewed_at:Date|string|null;
  ai_review_status:string;
  ai_model:string|null;
  result_release_at:Date|string|null;
  closing_at:Date|string;
  timezone:string;
};
type ReviewQuestionRow={
  question_id:string;
  order_index:number;
  question_text:string;
  answer_text:string;
  model_answer:string;
  marking_notes:string|null;
  maximum_marks:string|number;
  marks_awarded:string|number|null;
  feedback:string|null;
  ai_suggested_marks:string|number|null;
  ai_feedback:string|null;
  ai_rationale:string|null;
};

function forumDateTime(value:Date|string,timeZone:string){
  return new Intl.DateTimeFormat('en-NG',{dateStyle:'medium',timeStyle:'short',timeZone}).format(new Date(value));
}

export default async function SubmissionReviewPage({params}:RouteContext){
  await requireAdmin();
  const {id}=await params;
  if(!z.string().uuid().safeParse(id).success)notFound();
  const [submission]=await db()<SubmissionRow[]>`
    SELECT s.id,q.title,u.full_name,u.email,s.ai_consent_at,s.submitted_at,s.reviewed_at,s.ai_review_status,s.ai_model,
      q.result_release_at,q.closing_at,q.timezone
    FROM amayo_quiz_submissions s
    JOIN amayo_quizzes q ON q.id=s.quiz_id
    JOIN amayo_users u ON u.id=s.participant_id
    WHERE s.id=${id}::uuid
  `;
  if(!submission)notFound();
  const answers=await db()<ReviewQuestionRow[]>`
    SELECT a.question_id,a.answer_text,a.marks_awarded,a.feedback,a.ai_suggested_marks,a.ai_feedback,a.ai_rationale,
      q.order_index,q.question_text,q.model_answer,q.marking_notes,q.maximum_marks
    FROM amayo_quiz_answers a
    JOIN amayo_quiz_questions q
      ON q.quiz_id=a.quiz_id AND q.version=a.version AND q.id=a.question_id
    WHERE a.submission_id=${id}::uuid
    ORDER BY q.order_index
  `;
  const resultReleaseAt=submission.result_release_at||submission.closing_at;
  const questions:ReviewQuestion[]=answers.map(answer=>({
    questionId:answer.question_id,
    orderIndex:answer.order_index,
    questionText:answer.question_text,
    answerText:answer.answer_text,
    modelAnswer:answer.model_answer,
    markingNotes:answer.marking_notes,
    maximumMarks:Number(answer.maximum_marks),
    marksAwarded:answer.marks_awarded===null?null:Number(answer.marks_awarded),
    feedback:answer.feedback,
    aiSuggestedMarks:answer.ai_suggested_marks===null?null:Number(answer.ai_suggested_marks),
    aiFeedback:answer.ai_feedback,
    aiRationale:answer.ai_rationale
  }));
  return <main className="shell page">
    <header className="page-head"><div><span className="eyebrow" style={{color:'#946e28'}}>Human review</span><h1>{submission.title}</h1><p>{submission.full_name} · {submission.email} · Submitted {forumDateTime(submission.submitted_at,submission.timezone)}</p></div><Link className="button-outline" href="/admin/submissions">Back to submissions</Link></header>
    <section className="panel"><h2>Review details</h2><p>{submission.reviewed_at?`Last reviewed ${forumDateTime(submission.reviewed_at,submission.timezone)}.`:'This submission has not been reviewed yet.'} Participant results are scheduled for {forumDateTime(resultReleaseAt,submission.timezone)} ({submission.timezone}).</p></section>
    <SubmissionReviewForm submissionId={submission.id} questions={questions} reviewedAt={submission.reviewed_at?new Date(submission.reviewed_at).toISOString():null} aiReviewStatus={submission.ai_review_status} aiModel={submission.ai_model} aiMarkingAvailable={isAiProviderAvailable()} aiProviderDisclosure={getAiProviderDisclosure()} aiConsent={Boolean(submission.ai_consent_at)}/>
  </main>;
}
