import {NextResponse} from 'next/server';
import {z} from 'zod';
import {getSession} from '@/lib/auth';
import {db} from '@/lib/db';
import {reviewMatchesQuestions,submissionReviewSchema} from '@/lib/review';

type RouteContext={params:Promise<{id:string}>};
type ReviewQuestion={question_id:string;maximum_marks:string|number;marks_awarded:string|number|null};

export async function PATCH(request:Request,{params}:RouteContext){
  const session=await getSession();
  if(!session||session.role!=='ADMIN')return NextResponse.json({error:'Forbidden'},{status:403});
  const {id}=await params;
  if(!z.string().uuid().safeParse(id).success)return NextResponse.json({error:'Submission not found.'},{status:404});
  let body:unknown;
  try{
    body=await request.json();
  }catch{
    return NextResponse.json({error:'Submit valid review marks.'},{status:400});
  }
  const parsed=submissionReviewSchema.safeParse(body);
  if(!parsed.success)return NextResponse.json({error:'Provide a mark for every answer.'},{status:400});

  try{
    const result=await db().begin(async tx=>{
      const [submission]=await tx`
        SELECT id,quiz_id,version,reviewed_at
        FROM amayo_quiz_submissions WHERE id=${id}::uuid FOR UPDATE
      `;
      if(!submission)return {kind:'missing' as const};
      const questions=await tx<ReviewQuestion[]>`
        SELECT a.question_id,a.marks_awarded,q.maximum_marks
        FROM amayo_quiz_answers a
        JOIN amayo_quiz_questions q
          ON q.quiz_id=a.quiz_id AND q.version=a.version AND q.id=a.question_id
        WHERE a.submission_id=${id}::uuid
        ORDER BY q.order_index
      `;
      const limits=questions.map(question=>({id:question.question_id,maximumMarks:Number(question.maximum_marks)}));
      if(!questions.length||!reviewMatchesQuestions(limits,parsed.data.answers))return {kind:'invalid' as const};
      let totalMarks=0;
      let maximumMarks=0;
      for(const question of questions)maximumMarks+=Number(question.maximum_marks);
      for(const answer of parsed.data.answers){
        totalMarks+=answer.marksAwarded;
        await tx`
          UPDATE amayo_quiz_answers SET marks_awarded=${answer.marksAwarded},feedback=${answer.feedback||null}
          WHERE submission_id=${id}::uuid AND question_id=${answer.questionId}
        `;
      }
      await tx`
        UPDATE amayo_quiz_submissions SET reviewed_at=now(),reviewed_by=${session.userId}
        WHERE id=${id}::uuid
      `;
      await tx`
        INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,previous_data,new_data)
        VALUES(${session.userId},'SUBMISSION_REVIEWED','quiz_submission',${id}::uuid,
          ${JSON.stringify({reviewedAt:submission.reviewed_at,marks:questions.map(question=>({questionId:question.question_id,marksAwarded:question.marks_awarded}))})}::jsonb,
          ${JSON.stringify({quizId:submission.quiz_id,version:submission.version,totalMarks,maximumMarks,
            marks:parsed.data.answers.map(answer=>({questionId:answer.questionId,marksAwarded:answer.marksAwarded}))})}::jsonb)
      `;
      return {kind:'reviewed' as const,totalMarks,maximumMarks};
    });
    if(result.kind==='missing')return NextResponse.json({error:'Submission not found.'},{status:404});
    if(result.kind==='invalid')return NextResponse.json({error:'Marks must cover every answer and stay within each question’s maximum.'},{status:400});
    return NextResponse.json({ok:true,totalMarks:result.totalMarks,maximumMarks:result.maximumMarks});
  }catch(error){
    console.error('Submission review failed',error);
    return NextResponse.json({error:'Could not save the submission review.'},{status:500});
  }
}
