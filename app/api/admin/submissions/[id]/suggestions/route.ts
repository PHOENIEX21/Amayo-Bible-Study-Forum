import {NextResponse} from 'next/server';
import {z} from 'zod';
import {getSession} from '@/lib/auth';
import {db} from '@/lib/db';
import {getConfiguredAiProviders,isAiProviderAvailable,requestAiMarking} from '@/lib/ai-marking';

type RouteContext={params:Promise<{id:string}>};
type MarkingContext={
  quiz_id:string;
  version:number;
  ai_consent_at:Date|string|null;
  question_text:string;
  participant_answer:string;
  model_answer:string;
  marking_scheme:string;
  marking_notes:string|null;
  maximum_marks:string|number;
};

const requestSchema=z.object({
  questionId:z.string().uuid(),
  externalProcessingConfirmed:z.literal(true)
});

export async function POST(request:Request,{params}:RouteContext){
  const session=await getSession();
  if(!session||session.role!=='ADMIN')return NextResponse.json({error:'Forbidden'},{status:403});
  const {id}=await params;
  if(!z.string().uuid().safeParse(id).success)return NextResponse.json({error:'Submission not found.'},{status:404});
  if(!isAiProviderAvailable())return NextResponse.json({error:'No eligible production AI provider is configured. Continue with manual review.'},{status:503});
  let body:unknown;
  try{
    body=await request.json();
  }catch{
    return NextResponse.json({error:'Confirm external processing for a valid question.'},{status:400});
  }
  const parsed=requestSchema.safeParse(body);
  if(!parsed.success)return NextResponse.json({error:'Confirm external processing before requesting a suggestion.'},{status:400});
  const {questionId}=parsed.data;

  try{
    const [context]=await db()<MarkingContext[]>`
      SELECT s.quiz_id,s.version,s.ai_consent_at,q.question_text,a.answer_text AS participant_answer,
        q.model_answer,q.marking_scheme,q.marking_notes,q.maximum_marks
      FROM amayo_quiz_submissions s
      JOIN amayo_quiz_answers a ON a.submission_id=s.id AND a.question_id=${questionId}::uuid
      JOIN amayo_quiz_questions q
        ON q.quiz_id=a.quiz_id AND q.version=a.version AND q.id=a.question_id
      WHERE s.id=${id}::uuid
    `;
    if(!context)return NextResponse.json({error:'Submission question not found.'},{status:404});
    if(!context.ai_consent_at)return NextResponse.json({error:'The participant did not consent to AI processing. Continue with manual review.'},{status:409});
    await db()`
      INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data)
      VALUES(${session.userId},'AI_MARKING_REQUESTED','quiz_submission',${id}::uuid,
        ${JSON.stringify({quizId:context.quiz_id,version:context.version,questionId,
          providers:getConfiguredAiProviders().map(provider=>provider.name)})}::jsonb)
    `;
    const result=await requestAiMarking([{
      questionId,
      question:context.question_text,
      participantAnswer:context.participant_answer,
      examinerAnswer:context.model_answer,
      markingScheme:context.marking_scheme,
      markingNotes:context.marking_notes,
      maximumMarks:Number(context.maximum_marks)
    }]);
    if(!result.ok){
      console.error('AI marking suggestion provider failed',result.provider,result.error);
      return NextResponse.json({error:`${result.error} Continue with manual review.`},{status:502});
    }
    const suggestion=result.suggestions[0];
    await db()`
      INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data)
      VALUES(${session.userId},'AI_MARKING_SUGGESTION_RECEIVED','quiz_submission',${id}::uuid,
        ${JSON.stringify({quizId:context.quiz_id,version:context.version,questionId,
          provider:result.provider,model:result.model,
          suggestedMarks:suggestion.suggestedMarks})}::jsonb)
    `;
    return NextResponse.json({suggestion,provider:result.provider,model:result.model},{headers:{'Cache-Control':'no-store'}});
  }catch(error){
    console.error('AI marking suggestion failed',error);
    return NextResponse.json({error:'Could not create an AI marking suggestion.'},{status:500});
  }
}
