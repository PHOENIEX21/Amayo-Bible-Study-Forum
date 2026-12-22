import {NextResponse} from 'next/server';
import {z} from 'zod';
import {getSession} from '@/lib/auth';
import {db} from '@/lib/db';
import {answersMatchQuestions,canSubmitQuiz,quizSubmissionSchema} from '@/lib/participation';
import {isAiProviderAvailable,requestAiMarking,type AiMarkingInput} from '@/lib/ai-marking';

type RouteContext={params:Promise<{id:string}>};

function isUniqueViolation(error:unknown){
  return typeof error==='object'&&error!==null&&'code' in error&&error.code==='23505';
}

type MarkingRow={
  question_id:string;
  question_text:string;
  participant_answer:string;
  examiner_answer:string;
  marking_scheme:string;
  marking_notes:string|null;
  maximum_marks:string|number;
};

async function markSubmissionImmediately(submissionId:string,actorId:string){
  const rows=await db()<MarkingRow[]>`
    SELECT q.id AS question_id,q.question_text,a.answer_text AS participant_answer,
      q.model_answer AS examiner_answer,q.marking_scheme,q.marking_notes,q.maximum_marks
    FROM amayo_quiz_answers a
    JOIN amayo_quiz_questions q
      ON q.quiz_id=a.quiz_id AND q.version=a.version AND q.id=a.question_id
    WHERE a.submission_id=${submissionId}::uuid
    ORDER BY q.order_index
  `;
  if(!rows.length)return 'FAILED' as const;
  const answers:AiMarkingInput[]=rows.map(row=>({
    questionId:row.question_id,
    question:row.question_text,
    participantAnswer:row.participant_answer,
    examinerAnswer:row.examiner_answer,
    markingScheme:row.marking_scheme,
    markingNotes:row.marking_notes,
    maximumMarks:Number(row.maximum_marks)
  }));
  const result=await requestAiMarking(answers);
  if(!result.ok){
    await db().begin(async tx=>{
      await tx`
        UPDATE amayo_quiz_submissions
        SET ai_review_status='FAILED',ai_review_started_at=NULL,ai_review_error=${result.error.slice(0,500)}
        WHERE id=${submissionId}::uuid
      `;
      await tx`
        INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data)
        VALUES(${actorId},'AI_MARKING_FAILED','quiz_submission',${submissionId}::uuid,
          ${JSON.stringify({provider:result.provider,model:result.model,reason:result.error.slice(0,500),trigger:'SUBMISSION'})}::jsonb)
      `;
    });
    return 'FAILED' as const;
  }
  await db().begin(async tx=>{
    for(const suggestion of result.suggestions){
      await tx`
        UPDATE amayo_quiz_answers
        SET ai_suggested_marks=${suggestion.suggestedMarks},ai_feedback=${suggestion.feedback||null},
          ai_rationale=${suggestion.rationale}
        WHERE submission_id=${submissionId}::uuid AND question_id=${suggestion.questionId}::uuid
      `;
    }
    await tx`
      UPDATE amayo_quiz_submissions
      SET ai_review_status='COMPLETED',ai_reviewed_at=now(),ai_review_started_at=NULL,
        ai_review_error=NULL,ai_model=${`${result.provider} · ${result.model}`}
      WHERE id=${submissionId}::uuid
    `;
    await tx`
      INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data)
      VALUES(${actorId},'AI_MARKING_COMPLETED','quiz_submission',${submissionId}::uuid,
        ${JSON.stringify({provider:result.provider,model:result.model,answerCount:result.suggestions.length,trigger:'SUBMISSION'})}::jsonb)
    `;
  });
  return 'COMPLETED' as const;
}

export async function POST(request:Request,{params}:RouteContext){
  const session=await getSession();
  if(!session)return NextResponse.json({error:'Sign in to submit a quiz.'},{status:401});
  if(!canSubmitQuiz(session.role))return NextResponse.json({error:'Member access is required.'},{status:403});
  const {id}=await params;
  if(!z.string().uuid().safeParse(id).success)return NextResponse.json({error:'Quiz not found.'},{status:404});
  let body:unknown;
  try{
    body=await request.json();
  }catch{
    return NextResponse.json({error:'Submit valid quiz answers.'},{status:400});
  }
  const parsed=quizSubmissionSchema.safeParse(body);
  if(!parsed.success)return NextResponse.json({error:'Answer every question with a response before submitting.'},{status:400});
  const shouldAutoMark=isAiProviderAvailable();
  try{
    const result=await db().begin(async tx=>{
      const [quiz]=await tx<{
        id:string;current_version:number;status:string;is_open:boolean
      }[]>`
        SELECT id,current_version,status,
          (opening_at<=now() AND closing_at>now()) AS is_open
        FROM amayo_quizzes WHERE id=${id}::uuid FOR SHARE
      `;
      if(!quiz)return {kind:'missing' as const};
      if(quiz.status!=='PUBLISHED')return {kind:'unavailable' as const};
      const [existing]=await tx`
        SELECT id FROM amayo_quiz_submissions
        WHERE quiz_id=${id}::uuid AND participant_id=${session.userId}
      `;
      if(existing)return {kind:'duplicate' as const};
      if(!quiz.is_open)return {kind:'closed' as const};
      const questions=await tx`
        SELECT id FROM amayo_quiz_questions
        WHERE quiz_id=${id}::uuid AND version=${quiz.current_version}
        ORDER BY order_index
      `;
      const questionIds=questions.map(question=>question.id);
      if(!questionIds.length)return {kind:'unavailable' as const};
      if(!answersMatchQuestions(questionIds,parsed.data.answers))return {kind:'incomplete' as const};
      const [submission]=await tx`
        INSERT INTO amayo_quiz_submissions(quiz_id,version,participant_id,ai_review_status)
        VALUES(${id}::uuid,${quiz.current_version},${session.userId},
          ${shouldAutoMark?'PENDING':'NOT_REQUESTED'})
        RETURNING id,submitted_at
      `;
      for(const answer of parsed.data.answers){
        await tx`
          INSERT INTO amayo_quiz_answers(submission_id,quiz_id,version,question_id,answer_text)
          VALUES(${submission.id},${id}::uuid,${quiz.current_version},${answer.questionId},${answer.answerText})
        `;
      }
      await tx`
        UPDATE amayo_quiz_ai_summaries
        SET status='FAILED',summary=NULL,attempts=0,started_at=NULL,
          error='A new submission arrived after the last explanation; generate a fresh review.',
          updated_at=now()
        WHERE quiz_id=${id}::uuid AND version=${quiz.current_version}
          AND status IN ('COMPLETED','PROCESSING')
      `;
      await tx`
        INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data)
        VALUES(${session.userId},'QUIZ_SUBMITTED','quiz_submission',${submission.id},
          ${JSON.stringify({quizId:id,version:quiz.current_version,answerCount:parsed.data.answers.length,
            aiMarkingRequested:shouldAutoMark})}::jsonb)
      `;
      return {kind:'submitted' as const,submissionId:submission.id,submittedAt:submission.submitted_at};
    });
    if(result.kind==='missing')return NextResponse.json({error:'Quiz not found.'},{status:404});
    if(result.kind==='unavailable')return NextResponse.json({error:'This quiz is no longer available.'},{status:409});
    if(result.kind==='duplicate')return NextResponse.json({error:'You have already submitted this quiz.'},{status:409});
    if(result.kind==='closed')return NextResponse.json({error:'This quiz is not currently accepting submissions.'},{status:409});
    if(result.kind==='incomplete')return NextResponse.json({error:'Provide one answer for every question.'},{status:400});
    if(shouldAutoMark){
      await markSubmissionImmediately(result.submissionId,session.userId);
    }
    return NextResponse.json({ok:true,submittedAt:result.submittedAt},{status:201});
  }catch(error){
    if(isUniqueViolation(error))return NextResponse.json({error:'You have already submitted this quiz.'},{status:409});
    console.error('Participant quiz submission failed',error);
    return NextResponse.json({error:'Could not submit your answers.'},{status:500});
  }
}
