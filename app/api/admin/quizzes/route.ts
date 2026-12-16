import {NextResponse} from 'next/server';
import {ZodError} from 'zod';
import {getSession} from '@/lib/auth';
import {db} from '@/lib/db';
import {quizSchema} from '@/lib/quiz';

async function isAdmin(){
  const session=await getSession();
  return session?.role==='ADMIN'?session:null;
}

export async function GET(){
  const session=await isAdmin();
  if(!session)return NextResponse.json({error:'Forbidden'},{status:403});
  const quizzes=await db()`
    SELECT q.*,
      (SELECT count(*)::int FROM amayo_quiz_questions x
       WHERE x.quiz_id=q.id AND x.version=q.current_version) AS question_count
    FROM amayo_quizzes q ORDER BY q.updated_at DESC
  `;
  return NextResponse.json({quizzes});
}

export async function POST(request:Request){
  const session=await isAdmin();
  if(!session)return NextResponse.json({error:'Forbidden'},{status:403});
  try{
    const data=quizSchema.parse(await request.json());
    const result=await db().begin(async tx=>{
      const snapshot={title:data.title,quizType:data.quizType,instructions:data.instructions||null,questions:data.questions};
      const [quiz]=await tx`
        INSERT INTO amayo_quizzes(title,quiz_type,instructions,opening_at,closing_at,result_release_at,timezone,created_by)
        VALUES(${data.title},${data.quizType},${data.instructions||null},${data.openingAt},${data.closingAt},${data.resultReleaseAt||null},${data.timezone},${session.userId})
        RETURNING id
      `;
      await tx`
        INSERT INTO amayo_quiz_versions(quiz_id,version,title,quiz_type,instructions,opening_at,closing_at,result_release_at,timezone,snapshot,created_by)
        VALUES(${quiz.id},1,${data.title},${data.quizType},${data.instructions||null},${data.openingAt},${data.closingAt},${data.resultReleaseAt||null},${data.timezone},${JSON.stringify(snapshot)}::jsonb,${session.userId})
      `;
      for(const [index,question] of data.questions.entries()){
        await tx`
          INSERT INTO amayo_quiz_questions(quiz_id,version,order_index,question_text,model_answer,marking_scheme,maximum_marks,marking_notes)
          VALUES(${quiz.id},1,${index+1},${question.questionText},${question.modelAnswer},${question.markingScheme},${question.maximumMarks},${question.markingNotes||null})
        `;
      }
      await tx`
        INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data)
        VALUES(${session.userId},'QUIZ_CREATED','quiz',${quiz.id},${JSON.stringify({title:data.title,quizType:data.quizType,status:'DRAFT',questionCount:data.questions.length})}::jsonb)
      `;
      return quiz;
    });
    return NextResponse.json({id:result.id},{status:201});
  }catch(error){
    if(error instanceof ZodError)return NextResponse.json({error:'Check the quiz details. Include 1 to 10 complete questions and valid dates.'},{status:400});
    console.error('Quiz draft creation failed',error);
    return NextResponse.json({error:'Could not create quiz draft.'},{status:500});
  }
}
