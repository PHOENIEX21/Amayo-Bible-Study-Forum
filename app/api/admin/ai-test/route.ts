import {NextResponse} from 'next/server';
import {z} from 'zod';
import {getSession} from '@/lib/auth';
import {db} from '@/lib/db';
import {aiMarkingInstructions,extractGeminiOutputText,parseAiMarkingSuggestion} from '@/lib/ai-marking';

const requestSchema=z.object({confirmSyntheticTest:z.literal(true)});
const testSample={
  question:'Name one book of the Bible.',
  participantAnswer:'Genesis',
  modelAnswer:'Genesis is one book of the Bible.',
  markingScheme:'Award 1 mark for naming a book of the Bible.',
  markingNotes:null,
  maximumMarks:1
};

export async function POST(request:Request){
  const session=await getSession();
  if(!session||session.role!=='ADMIN')return NextResponse.json({error:'Forbidden'},{status:403});
  let body:unknown;
  try{
    body=await request.json();
  }catch{
    return NextResponse.json({error:'Confirm the synthetic AI test.'},{status:400});
  }
  if(!requestSchema.safeParse(body).success)return NextResponse.json({error:'Confirm the synthetic AI test.'},{status:400});
  if(process.env.GEMINI_TEST_ADULTS_ONLY!=='true')return NextResponse.json({error:'Gemini testing is disabled unless this Forum is limited to adults (18+). Check Google Gemini API terms.'},{status:403});
  const apiKey=process.env.GEMINI_API_KEY?.trim();
  if(!apiKey)return NextResponse.json({error:'Add GEMINI_API_KEY to .env.local to test Gemini.'},{status:503});

  const model=process.env.GEMINI_TEST_MODEL?.trim()||'gemini-4-hydrogen';
  try{
    await db()`INSERT INTO amayo_audit_events(actor_id,action,entity,new_data)
      VALUES(${session.userId},'AI_MARKING_SYNTHETIC_TEST_REQUESTED','system',
        ${JSON.stringify({provider:'Google Gemini',model,syntheticOnly:true})}::jsonb)`;
    let response:Response;
    try{
      response=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,{
        method:'POST',
        headers:{'x-goog-api-key':apiKey,'Content-Type':'application/json'},
        cache:'no-store',
        signal:AbortSignal.timeout(30000),
        body:JSON.stringify({
          systemInstruction:{parts:[{text:aiMarkingInstructions}]},
          contents:[{role:'user',parts:[{text:JSON.stringify(testSample)}]}],
          generationConfig:{
            temperature:0.1,
            maxOutputTokens:500,
            responseMimeType:'application/json',
            responseSchema:{
              type:'OBJECT',
              properties:{
                suggestedMarks:{type:'NUMBER'},
                rationale:{type:'STRING'},
                feedback:{type:'STRING'}
              },
              required:['suggestedMarks','rationale','feedback']
            }
          }
        })
      });
    }catch(error){
      console.error('Gemini synthetic test request failed',error instanceof Error?error.name:'Unknown error');
      return NextResponse.json({error:'Gemini could not be reached. Check the key and try again.'},{status:502});
    }
    if(!response.ok){
      console.error('Gemini synthetic test returned status',response.status);
      return NextResponse.json({error:'Gemini could not produce a test suggestion. Check model availability and API limits.'},{status:502});
    }
    let payload:unknown;
    try{
      payload=await response.json();
    }catch{
      return NextResponse.json({error:'Gemini returned an unreadable response.'},{status:502});
    }
    const output=extractGeminiOutputText(payload);
    const suggestion=output?parseAiMarkingSuggestion(output,testSample.maximumMarks):null;
    if(!suggestion)return NextResponse.json({error:'Gemini returned an invalid suggestion.'},{status:502});
    await db()`INSERT INTO amayo_audit_events(actor_id,action,entity,new_data)
      VALUES(${session.userId},'AI_MARKING_SYNTHETIC_TEST_SUCCEEDED','system',
        ${JSON.stringify({provider:'Google Gemini',model,suggestedMarks:suggestion.suggestedMarks,syntheticOnly:true})}::jsonb)`;
    return NextResponse.json({provider:'Google Gemini',model,suggestion},{headers:{'Cache-Control':'no-store'}});
  }catch(error){
    console.error('Gemini synthetic test failed',error);
    return NextResponse.json({error:'Could not complete the synthetic AI test.'},{status:500});
  }
}
