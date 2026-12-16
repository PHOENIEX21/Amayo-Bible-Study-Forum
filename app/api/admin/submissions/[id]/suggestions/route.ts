import {NextResponse} from 'next/server';
import {z} from 'zod';
import {getSession} from '@/lib/auth';
import {db} from '@/lib/db';
import {aiMarkingInstructions,extractOpenAIOutputText,parseAiMarkingSuggestion} from '@/lib/ai-marking';

type RouteContext={params:Promise<{id:string}>};
type MarkingContext={
  quiz_id:string;
  version:number;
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
  const apiKey=process.env.OPENAI_API_KEY?.trim();
  if(!apiKey)return NextResponse.json({error:'AI suggestions are not configured. Continue with manual review.'},{status:503});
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
      SELECT s.quiz_id,s.version,q.question_text,a.answer_text AS participant_answer,
        q.model_answer,q.marking_scheme,q.marking_notes,q.maximum_marks
      FROM amayo_quiz_submissions s
      JOIN amayo_quiz_answers a ON a.submission_id=s.id AND a.question_id=${questionId}::uuid
      JOIN amayo_quiz_questions q
        ON q.quiz_id=a.quiz_id AND q.version=a.version AND q.id=a.question_id
      WHERE s.id=${id}::uuid
    `;
    if(!context)return NextResponse.json({error:'Submission question not found.'},{status:404});
    const model=process.env.OPENAI_MODEL?.trim()||'gpt-4.1-mini';
    await db()`
      INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data)
      VALUES(${session.userId},'AI_MARKING_REQUESTED','quiz_submission',${id}::uuid,
        ${JSON.stringify({quizId:context.quiz_id,version:context.version,questionId,provider:'OpenAI',model})}::jsonb)
    `;
    let response:Response;
    try{
      response=await fetch('https://api.openai.com/v1/responses',{
        method:'POST',
        headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json'},
        cache:'no-store',
        signal:AbortSignal.timeout(30000),
        body:JSON.stringify({
          model,
          store:false,
          max_output_tokens:600,
          input:[
            {role:'developer',content:aiMarkingInstructions},
            {role:'user',content:JSON.stringify({
              question:context.question_text,
              participantAnswer:context.participant_answer,
              modelAnswer:context.model_answer,
              markingScheme:context.marking_scheme,
              markingNotes:context.marking_notes,
              maximumMarks:Number(context.maximum_marks)
            })}
          ],
          text:{
            format:{
              type:'json_schema',
              name:'quiz_marking_suggestion',
              strict:true,
              schema:{
                type:'object',
                properties:{
                  suggestedMarks:{type:'number'},
                  rationale:{type:'string'},
                  feedback:{type:'string'}
                },
                required:['suggestedMarks','rationale','feedback'],
                additionalProperties:false
              }
            }
          }
        })
      });
    }catch(error){
      console.error('AI marking provider request failed',error instanceof Error?error.name:'Unknown error');
      return NextResponse.json({error:'The AI provider could not be reached. Continue with manual review.'},{status:502});
    }
    if(!response.ok){
      console.error('AI marking provider returned status',response.status);
      return NextResponse.json({error:'The AI provider could not produce a suggestion. Continue with manual review.'},{status:502});
    }
    let payload:unknown;
    try{
      payload=await response.json();
    }catch{
      return NextResponse.json({error:'The AI provider returned an unreadable response. Continue with manual review.'},{status:502});
    }
    const output=extractOpenAIOutputText(payload);
    const suggestion=output?parseAiMarkingSuggestion(output,Number(context.maximum_marks)):null;
    if(!suggestion)return NextResponse.json({error:'The AI provider returned an invalid suggestion. Continue with manual review.'},{status:502});
    await db()`
      INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data)
      VALUES(${session.userId},'AI_MARKING_SUGGESTION_RECEIVED','quiz_submission',${id}::uuid,
        ${JSON.stringify({quizId:context.quiz_id,version:context.version,questionId,provider:'OpenAI',model,
          suggestedMarks:suggestion.suggestedMarks})}::jsonb)
    `;
    return NextResponse.json({suggestion,model},{headers:{'Cache-Control':'no-store'}});
  }catch(error){
    console.error('AI marking suggestion failed',error);
    return NextResponse.json({error:'Could not create an AI marking suggestion.'},{status:500});
  }
}
