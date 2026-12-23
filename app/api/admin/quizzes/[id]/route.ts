import {NextResponse} from 'next/server';
import {z} from 'zod';
import {getAdminApiSession} from '@/lib/api-access';
import {db} from '@/lib/db';
import {quizSchema} from '@/lib/quiz';

type RouteContext={params:Promise<{id:string}>};

export async function GET(_request:Request,{params}:RouteContext){
  const {response}=await getAdminApiSession();
  if(response)return response;
  const {id}=await params;
  const [quiz]=await db()`SELECT * FROM amayo_quizzes WHERE id=${id}::uuid`;
  if(!quiz)return NextResponse.json({error:'Quiz not found'},{status:404});
  const questions=await db()`SELECT * FROM amayo_quiz_questions WHERE quiz_id=${id}::uuid AND version=${quiz.current_version} ORDER BY order_index`;
  return NextResponse.json({quiz,questions});
}

export async function PATCH(request:Request,{params}:RouteContext){
  const {session,response}=await getAdminApiSession();
  if(response)return response;
  try{
    const {id}=await params;
    const data=quizSchema.parse(await request.json());
    const result=await db().begin(async tx=>{
      const [quiz]=await tx`SELECT * FROM amayo_quizzes WHERE id=${id}::uuid FOR UPDATE`;
      if(!quiz)return {kind:'missing' as const};
      if(quiz.status==='PUBLISHED'||quiz.status==='CLOSED'||quiz.status==='ARCHIVED'){
        await tx`
          UPDATE amayo_quizzes SET title=${data.title},instructions=${data.instructions||null},
            opening_at=${data.openingAt},closing_at=${data.closingAt},
            result_release_at=${data.resultReleaseAt||null},timezone=${data.timezone},updated_at=now()
          WHERE id=${id}::uuid
        `;
        await tx`
          INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,previous_data,new_data)
          VALUES(${session.userId},'QUIZ_SETTINGS_EDITED','quiz',${id}::uuid,
            ${JSON.stringify({status:quiz.status,openingAt:quiz.opening_at,closingAt:quiz.closing_at,
              resultReleaseAt:quiz.result_release_at,timezone:quiz.timezone})}::jsonb,
            ${JSON.stringify({status:quiz.status,openingAt:data.openingAt,closingAt:data.closingAt,
              resultReleaseAt:data.resultReleaseAt||null,timezone:data.timezone})}::jsonb)
        `;
        return {kind:'settings_updated' as const,version:quiz.current_version};
      }
      if(quiz.status!=='DRAFT')return {kind:'locked' as const};
      const version=quiz.current_version+1;
      const snapshot={title:data.title,quizType:data.quizType,instructions:data.instructions||null,questions:data.questions};
      await tx`
        UPDATE amayo_quizzes SET title=${data.title},quiz_type=${data.quizType},instructions=${data.instructions||null},
          opening_at=${data.openingAt},closing_at=${data.closingAt},result_release_at=${data.resultReleaseAt||null},
          timezone=${data.timezone},current_version=${version},updated_at=now()
        WHERE id=${id}::uuid
      `;
      await tx`
        INSERT INTO amayo_quiz_versions(quiz_id,version,title,quiz_type,instructions,opening_at,closing_at,result_release_at,timezone,snapshot,created_by)
        VALUES(${id}::uuid,${version},${data.title},${data.quizType},${data.instructions||null},${data.openingAt},${data.closingAt},${data.resultReleaseAt||null},${data.timezone},${JSON.stringify(snapshot)}::jsonb,${session.userId})
      `;
      for(const [index,question] of data.questions.entries()){
        await tx`
          INSERT INTO amayo_quiz_questions(quiz_id,version,order_index,question_text,model_answer,marking_scheme,maximum_marks,marking_notes)
          VALUES(${id}::uuid,${version},${index+1},${question.questionText},${question.modelAnswer},${question.markingScheme||question.modelAnswer},${question.maximumMarks},${question.markingNotes||null})
        `;
      }
      await tx`
        INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,previous_data,new_data)
        VALUES(${session.userId},'QUIZ_EDITED','quiz',${id}::uuid,
          ${JSON.stringify({version:quiz.current_version,status:quiz.status})}::jsonb,
          ${JSON.stringify({version,status:'DRAFT'})}::jsonb)
      `;
      return {kind:'updated' as const,version};
    });
    if(result.kind==='missing')return NextResponse.json({error:'Quiz not found'},{status:404});
    if(result.kind==='locked')return NextResponse.json({error:'Only drafts can be edited. Published quiz versions are locked.'},{status:409});
    if(result.kind==='settings_updated')return NextResponse.json({ok:true,version:result.version});
    return NextResponse.json({ok:true,version:result.version});
  }catch(error){
    if(error instanceof z.ZodError)return NextResponse.json({error:'Check the quiz details. Daily quizzes need one examiner answer; other quizzes need 1 to 10 complete questions and valid dates.'},{status:400});
    console.error('Quiz draft edit failed',error);
    return NextResponse.json({error:'Could not update quiz draft.'},{status:500});
  }
}

const actionSchema=z.object({
  action:z.enum(['PUBLISH','CLOSE','ARCHIVE','DUPLICATE']),
  reason:z.string().trim().min(3).max(500).optional()
});

export async function POST(request:Request,{params}:RouteContext){
  const {session,response}=await getAdminApiSession();
  if(response)return response;
  try{
    const {id}=await params;
    const {action,reason}=actionSchema.parse(await request.json());
    if(action==='DUPLICATE'){
      const copy=await db().begin(async tx=>{
        const [source]=await tx`SELECT * FROM amayo_quizzes WHERE id=${id}::uuid FOR SHARE`;
        if(!source)return null;
        const [created]=await tx`
          INSERT INTO amayo_quizzes(title,quiz_type,instructions,opening_at,closing_at,result_release_at,timezone,created_by)
          VALUES(${source.title+' (Copy)'},${source.quiz_type},${source.instructions},${source.opening_at},${source.closing_at},${source.result_release_at},${source.timezone},${session.userId})
          RETURNING id
        `;
        const questions=await tx`SELECT * FROM amayo_quiz_questions WHERE quiz_id=${id}::uuid AND version=${source.current_version} ORDER BY order_index`;
        const snapshot={title:source.title+' (Copy)',quizType:source.quiz_type,instructions:source.instructions,questions:questions.map((q:any)=>({questionText:q.question_text,modelAnswer:q.model_answer,markingScheme:q.marking_scheme,maximumMarks:Number(q.maximum_marks),markingNotes:q.marking_notes}))};
        await tx`
          INSERT INTO amayo_quiz_versions(quiz_id,version,title,quiz_type,instructions,opening_at,closing_at,result_release_at,timezone,snapshot,created_by)
          VALUES(${created.id},1,${source.title+' (Copy)'},${source.quiz_type},${source.instructions},${source.opening_at},${source.closing_at},${source.result_release_at},${source.timezone},${JSON.stringify(snapshot)}::jsonb,${session.userId})
        `;
        for(const [index,q] of questions.entries()){
          await tx`
            INSERT INTO amayo_quiz_questions(quiz_id,version,order_index,question_text,model_answer,marking_scheme,maximum_marks,marking_notes)
            VALUES(${created.id},1,${index+1},${q.question_text},${q.model_answer},${q.marking_scheme},${q.maximum_marks},${q.marking_notes})
          `;
        }
        await tx`
          INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data)
          VALUES(${session.userId},'QUIZ_DUPLICATED','quiz',${created.id},${JSON.stringify({sourceQuizId:id,status:'DRAFT'})}::jsonb)
        `;
        return created;
      });
      if(!copy)return NextResponse.json({error:'Quiz not found'},{status:404});
      return NextResponse.json({id:copy.id,status:'DRAFT'},{status:201});
    }

    const expected=action==='PUBLISH'?'DRAFT':action==='CLOSE'?'PUBLISHED':null;
    if(action==='PUBLISH'){
      const result=await db().begin(async tx=>{
        const [quiz]=await tx`SELECT * FROM amayo_quizzes WHERE id=${id}::uuid FOR UPDATE`;
        if(!quiz)return {kind:'missing' as const};
        if(quiz.status!=='DRAFT')return {kind:'invalid' as const};
        const questions=await tx`SELECT id FROM amayo_quiz_questions WHERE quiz_id=${id}::uuid AND version=${quiz.current_version}`;
        if(!questions.length)return {kind:'empty' as const};
        if(new Date(quiz.opening_at)>=new Date(quiz.closing_at))return {kind:'dates' as const};
        await tx`UPDATE amayo_quizzes SET status='PUBLISHED',published_at=now(),updated_at=now() WHERE id=${id}::uuid`;
        await tx`UPDATE amayo_quiz_versions SET published_at=now() WHERE quiz_id=${id}::uuid AND version=${quiz.current_version}`;
        await tx`
          INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data,reason)
          VALUES(${session.userId},'QUIZ_PUBLISHED','quiz',${id}::uuid,${JSON.stringify({status:'PUBLISHED'})}::jsonb,${reason||null})
        `;
        return {kind:'published' as const};
      });
      if(result.kind==='missing')return NextResponse.json({error:'Quiz not found'},{status:404});
      if(result.kind==='empty')return NextResponse.json({error:'Add at least one question before publishing.'},{status:400});
      if(result.kind==='dates')return NextResponse.json({error:'Quiz opening and closing times are invalid.'},{status:400});
      if(result.kind==='invalid')return NextResponse.json({error:'Only a draft quiz can be published.'},{status:409});
      return NextResponse.json({ok:true,status:'PUBLISHED'});
    }

    const targetStatus=action==='CLOSE'?'CLOSED':'ARCHIVED';
    const result=await db().begin(async tx=>{
      const [quiz]=await tx`SELECT status FROM amayo_quizzes WHERE id=${id}::uuid FOR UPDATE`;
      if(!quiz)return {kind:'missing' as const};
      if(action==='CLOSE'&&quiz.status!=='PUBLISHED')return {kind:'invalid' as const};
      if(action==='ARCHIVE'&&quiz.status==='ARCHIVED')return {kind:'invalid' as const};
      await tx`
        UPDATE amayo_quizzes SET status=${targetStatus},
          closed_at=CASE WHEN ${action==='CLOSE'} THEN now() ELSE closed_at END,
          archived_at=CASE WHEN ${action==='ARCHIVE'} THEN now() ELSE archived_at END,updated_at=now()
        WHERE id=${id}::uuid
      `;
      await tx`
        INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data,reason)
        VALUES(${session.userId},${action==='CLOSE'?'QUIZ_CLOSED':'QUIZ_ARCHIVED'},'quiz',${id}::uuid,${JSON.stringify({status:targetStatus})}::jsonb,${reason||null})
      `;
      return {kind:'updated' as const};
    });
    if(result.kind==='missing')return NextResponse.json({error:'Quiz not found'},{status:404});
    if(result.kind==='invalid')return NextResponse.json({error:action==='CLOSE'?'Only published quizzes can be closed.':'Quiz is already archived.'},{status:409});
    return NextResponse.json({ok:true,status:targetStatus});
  }catch(error){
    if(error instanceof z.ZodError)return NextResponse.json({error:'Invalid quiz action.'},{status:400});
    console.error('Quiz action failed',error);
    return NextResponse.json({error:'Could not complete quiz action.'},{status:500});
  }
}
