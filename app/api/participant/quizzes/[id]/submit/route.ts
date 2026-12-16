import {NextResponse} from 'next/server';
import {z} from 'zod';
import {getSession} from '@/lib/auth';
import {db} from '@/lib/db';
import {answersMatchQuestions,canSubmitQuiz,quizSubmissionSchema} from '@/lib/participation';
import {isAiProviderAvailable} from '@/lib/ai-marking';

type RouteContext={params:Promise<{id:string}>};

function isUniqueViolation(error:unknown){
  return typeof error==='object'&&error!==null&&'code' in error&&error.code==='23505';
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
  const requestSchema=quizSubmissionSchema.extend({externalProcessingConfirmed:z.boolean().optional()});
  const parsed=requestSchema.safeParse(body);
  if(!parsed.success)return NextResponse.json({error:'Answer every question with a response before submitting.'},{status:400});
  const shouldAutoMark=isAiProviderAvailable()&&Boolean(parsed.data.externalProcessingConfirmed);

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
        INSERT INTO amayo_quiz_submissions(quiz_id,version,participant_id,ai_review_status,ai_consent_at)
        VALUES(${id}::uuid,${quiz.current_version},${session.userId},
          ${shouldAutoMark?'PENDING':'NOT_REQUESTED'},CASE WHEN ${shouldAutoMark} THEN now() ELSE NULL END)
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
      return {kind:'submitted' as const,submittedAt:submission.submitted_at};
    });
    if(result.kind==='missing')return NextResponse.json({error:'Quiz not found.'},{status:404});
    if(result.kind==='unavailable')return NextResponse.json({error:'This quiz is no longer available.'},{status:409});
    if(result.kind==='duplicate')return NextResponse.json({error:'You have already submitted this quiz.'},{status:409});
    if(result.kind==='closed')return NextResponse.json({error:'This quiz is not currently accepting submissions.'},{status:409});
    if(result.kind==='incomplete')return NextResponse.json({error:'Provide one answer for every question.'},{status:400});
    const aiReviewStatus=shouldAutoMark?'PENDING':'NOT_REQUESTED';
    return NextResponse.json({ok:true,submittedAt:result.submittedAt,aiReviewStatus},{status:201});
  }catch(error){
    if(isUniqueViolation(error))return NextResponse.json({error:'You have already submitted this quiz.'},{status:409});
    console.error('Participant quiz submission failed',error);
    return NextResponse.json({error:'Could not submit your answers.'},{status:500});
  }
}
