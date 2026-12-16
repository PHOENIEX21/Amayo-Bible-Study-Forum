import {NextResponse} from 'next/server';
import {z} from 'zod';
import {getAdminApiSession} from '@/lib/api-access';
import {db} from '@/lib/db';
import {
  getConfiguredAiProviders,
  isAiProviderAvailable,
  requestAiLeaderboardSummary,
  requestAiMarking,
  type AiLeaderboardEntryInput,
  type AiMarkingInput
} from '@/lib/ai-marking';

export const maxDuration=60;

type RouteContext={params:Promise<{id:string}>};
type ClaimedSubmission={id:string;quiz_id:string;version:number;title:string};
type SummaryQuiz={quiz_id:string;version:number;title:string};
type MarkingInputRow={
  question_id:string;
  question_text:string;
  participant_answer:string;
  examiner_answer:string;
  marking_scheme:string;
  marking_notes:string|null;
  maximum_marks:string|number;
};
type SummaryAnswerRow={
  submission_id:string;
  submitted_at:Date|string;
  ai_consent_at:Date|string|null;
  question_text:string;
  answer_text:string;
  model_answer:string;
  marking_scheme:string;
  marking_notes:string|null;
  marks_awarded:string|number|null;
  ai_rationale:string|null;
  maximum_marks:string|number;
};

const requestSchema=z.object({externalProcessingConfirmed:z.literal(true)});
const batchSize=30;

async function claimPendingSubmissions(quizId:string){
  return db().begin(async tx=>tx<ClaimedSubmission[]>`
    WITH candidates AS (
      SELECT s.id,s.quiz_id,s.version
      FROM amayo_quiz_submissions s
      JOIN amayo_quizzes q ON q.id=s.quiz_id
      WHERE s.quiz_id=${quizId}::uuid AND q.status IN ('PUBLISHED','CLOSED')
        AND q.quiz_type='DAILY' AND s.version=q.current_version
        AND s.ai_consent_at IS NOT NULL AND s.ai_review_attempts<3
        AND (s.ai_review_status IN ('PENDING','FAILED')
          OR (s.ai_review_status='PROCESSING' AND s.ai_review_started_at<now()-interval '10 minutes'))
      ORDER BY s.submitted_at
      FOR UPDATE OF s SKIP LOCKED
      LIMIT ${batchSize}
    )
    UPDATE amayo_quiz_submissions s
    SET ai_review_status='PROCESSING',ai_review_started_at=now(),
      ai_review_attempts=s.ai_review_attempts+1,ai_review_error=NULL
    FROM candidates c
    JOIN amayo_quizzes q ON q.id=c.quiz_id
    WHERE s.id=c.id
    RETURNING s.id,s.quiz_id,s.version,q.title
  `);
}

async function recordMarkingFailure(submission:ClaimedSubmission,reason:string,actorId:string,provider:string|null){
  await db().begin(async tx=>{
    await tx`
      UPDATE amayo_quiz_submissions
      SET ai_review_status='FAILED',ai_review_started_at=NULL,ai_review_error=${reason.slice(0,500)}
      WHERE id=${submission.id}::uuid AND ai_review_status='PROCESSING'
    `;
    await tx`
      INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data)
      VALUES(${actorId},'AI_MARKING_FAILED','quiz_submission',${submission.id}::uuid,
        ${JSON.stringify({quizId:submission.quiz_id,version:submission.version,provider,reason:reason.slice(0,500)})}::jsonb)
    `;
  });
}

async function processSubmission(submission:ClaimedSubmission,actorId:string){
  const rows=await db()<MarkingInputRow[]>`
    SELECT q.id AS question_id,q.question_text,a.answer_text AS participant_answer,
      q.model_answer AS examiner_answer,q.marking_scheme,q.marking_notes,q.maximum_marks
    FROM amayo_quiz_answers a
    JOIN amayo_quiz_questions q
      ON q.quiz_id=a.quiz_id AND q.version=a.version AND q.id=a.question_id
    WHERE a.submission_id=${submission.id}::uuid
    ORDER BY q.order_index
  `;
  if(!rows.length){
    await recordMarkingFailure(submission,'No saved answers were available for AI marking.',actorId,null);
    return 'FAILED' as const;
  }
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
    console.error('On-demand AI marking failed',submission.id,result.error);
    await recordMarkingFailure(submission,result.error,actorId,result.provider);
    return 'FAILED' as const;
  }
  const aiModel=`${result.provider} · ${result.model}`;
  await db().begin(async tx=>{
    const [current]=await tx<{reviewed_at:Date|string|null}[]>`
      SELECT reviewed_at FROM amayo_quiz_submissions WHERE id=${submission.id}::uuid FOR UPDATE
    `;
    if(!current)throw new Error('Claimed submission disappeared before marking was saved.');
    for(const suggestion of result.suggestions){
      if(current.reviewed_at){
        await tx`
          UPDATE amayo_quiz_answers
          SET ai_suggested_marks=${suggestion.suggestedMarks},ai_feedback=${suggestion.feedback||null},
            ai_rationale=${suggestion.rationale}
          WHERE submission_id=${submission.id}::uuid AND question_id=${suggestion.questionId}::uuid
        `;
      }else{
        await tx`
          UPDATE amayo_quiz_answers
          SET marks_awarded=${suggestion.suggestedMarks},feedback=${suggestion.feedback||null},
            ai_suggested_marks=${suggestion.suggestedMarks},ai_feedback=${suggestion.feedback||null},
            ai_rationale=${suggestion.rationale}
          WHERE submission_id=${submission.id}::uuid AND question_id=${suggestion.questionId}::uuid
        `;
      }
    }
    await tx`
      UPDATE amayo_quiz_submissions
      SET ai_review_status='COMPLETED',ai_reviewed_at=now(),ai_review_started_at=NULL,
        ai_review_error=NULL,ai_model=${aiModel}
      WHERE id=${submission.id}::uuid
    `;
    await tx`
      INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data)
      VALUES(${actorId},'AI_MARKING_COMPLETED','quiz_submission',${submission.id}::uuid,
        ${JSON.stringify({quizId:submission.quiz_id,version:submission.version,provider:result.provider,model:result.model,
          answerCount:result.suggestions.length,trigger:'ADMIN'})}::jsonb)
    `;
  });
  return 'COMPLETED' as const;
}

async function generateSummary(quiz:SummaryQuiz,actorId:string){
  const [claim]=await db()< {quiz_id:string}[]>`
    INSERT INTO amayo_quiz_ai_summaries(quiz_id,version,status,attempts,started_at)
    VALUES(${quiz.quiz_id}::uuid,${quiz.version},'PROCESSING',1,now())
    ON CONFLICT(quiz_id,version) DO UPDATE SET
      status='PROCESSING',summary=NULL,model=NULL,attempts=1,
      started_at=now(),error=NULL,updated_at=now()
    WHERE amayo_quiz_ai_summaries.status<>'PROCESSING'
      OR amayo_quiz_ai_summaries.started_at<now()-interval '10 minutes'
    RETURNING quiz_id
  `;
  if(!claim)return {ok:false as const,error:'A top-three explanation is already being generated.'};

  const rows=await db()<SummaryAnswerRow[]>`
    SELECT s.id AS submission_id,s.submitted_at,s.ai_consent_at,
      q.question_text,a.answer_text,q.model_answer,q.marking_scheme,q.marking_notes,
      a.marks_awarded,a.ai_rationale,q.maximum_marks
    FROM amayo_quiz_submissions s
    JOIN amayo_quiz_answers a ON a.submission_id=s.id
    JOIN amayo_quiz_questions q
      ON q.quiz_id=a.quiz_id AND q.version=a.version AND q.id=a.question_id
    WHERE s.quiz_id=${quiz.quiz_id}::uuid AND s.version=${quiz.version}
    ORDER BY s.submitted_at,q.order_index
  `;
  const entries=new Map<string,{
    submissionId:string;
    submittedAt:Date|string;
    hasAiConsent:boolean;
    totalMarks:number;
    maximumMarks:number;
    answers:SummaryAnswerRow[];
  }>();
  for(const row of rows){
    const entry=entries.get(row.submission_id)||{
      submissionId:row.submission_id,
      submittedAt:row.submitted_at,
      hasAiConsent:Boolean(row.ai_consent_at),
      totalMarks:0,
      maximumMarks:0,
      answers:[]
    };
    entry.totalMarks+=Number(row.marks_awarded||0);
    entry.maximumMarks+=Number(row.maximum_marks);
    entry.answers.push(row);
    entries.set(row.submission_id,entry);
  }
  const ranked=Array.from(entries.values()).sort((a,b)=>
    b.totalMarks-a.totalMarks||new Date(a.submittedAt).getTime()-new Date(b.submittedAt).getTime()
  );
  let previousScore:number|null=null;
  let previousPlace=0;
  const topThree=ranked.slice(0,3).map((entry,index)=>{
    if(index===0||entry.totalMarks!==previousScore){
      previousPlace=index+1;
      previousScore=entry.totalMarks;
    }
    return {...entry,place:previousPlace,entryLabel:`Entry ${index+1}`};
  });
  if(!topThree.length){
    const error='No marked submissions were available for the daily summary.';
    await db()`
      UPDATE amayo_quiz_ai_summaries
      SET status='FAILED',summary=NULL,model=NULL,started_at=NULL,error=${error},updated_at=now()
      WHERE quiz_id=${quiz.quiz_id}::uuid AND version=${quiz.version} AND status='PROCESSING'
    `;
    return {ok:false as const,error};
  }
  const context:AiLeaderboardEntryInput[]=topThree.map(entry=>({
    entryLabel:entry.entryLabel,
    officialPlace:entry.place,
    officialScore:entry.totalMarks,
    maximumMarks:entry.maximumMarks,
    answers:entry.answers.map(answer=>({
      question:answer.question_text||'Question shared outside the Forum',
      participantAnswer:entry.hasAiConsent?answer.answer_text:null,
      examinerAnswer:answer.model_answer,
      markingScheme:answer.marking_scheme,
      markingNotes:answer.marking_notes,
      marksAwarded:Number(answer.marks_awarded||0),
      maximumMarks:Number(answer.maximum_marks),
      savedAiRationale:answer.ai_rationale
    }))
  }));
  const explanation=await requestAiLeaderboardSummary(quiz.title,context);
  if(!explanation.ok){
    await db()`
      UPDATE amayo_quiz_ai_summaries
      SET status='FAILED',summary=NULL,model=${explanation.provider&&explanation.model?`${explanation.provider} · ${explanation.model}`:null},started_at=NULL,
        error=${explanation.error.slice(0,500)},updated_at=now()
      WHERE quiz_id=${quiz.quiz_id}::uuid AND version=${quiz.version} AND status='PROCESSING'
    `;
    return {ok:false as const,error:explanation.error};
  }
  const aiModel=`${explanation.provider} · ${explanation.model}`;
  const summary={
    summary:explanation.summary.summary,
    topThree:explanation.summary.explanations.map(item=>({
      submissionId:topThree.find(entry=>entry.entryLabel===item.entryLabel)!.submissionId,
      entryLabel:item.entryLabel,
      place:item.place,
      explanation:item.explanation
    }))
  };
  const saved=await db().begin(async tx=>{
    const [updated]=await tx<{quiz_id:string}[]>`
      UPDATE amayo_quiz_ai_summaries
      SET status='COMPLETED',summary=${JSON.stringify(summary)}::jsonb,model=${aiModel},
        started_at=NULL,error=NULL,updated_at=now()
      WHERE quiz_id=${quiz.quiz_id}::uuid AND version=${quiz.version} AND status='PROCESSING'
      RETURNING quiz_id
    `;
    if(!updated)return false;
    await tx`
      INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data)
      VALUES(${actorId},'AI_DAILY_TOP_THREE_READY','quiz',${quiz.quiz_id}::uuid,
        ${JSON.stringify({version:quiz.version,provider:explanation.provider,model:explanation.model,
          topThreeCount:summary.topThree.length,trigger:'ADMIN'})}::jsonb)
    `;
    return true;
  });
  if(!saved)return {ok:false as const,error:'A new submission arrived during this review. Run the review again to include it.'};
  return {
    ok:true as const,
    summary,
    provider:explanation.provider,
    model:explanation.model,
    leaderboard:topThree.map(entry=>({
      label:entry.entryLabel,
      place:entry.place,
      score:entry.totalMarks,
      maximum:entry.maximumMarks
    }))
  };
}

export async function POST(request:Request,{params}:RouteContext){
  const {session,response:authResponse}=await getAdminApiSession();
  if(authResponse)return authResponse;
  const {id}=await params;
  if(!z.string().uuid().safeParse(id).success)return NextResponse.json({error:'Quiz not found.'},{status:404});
  if(!isAiProviderAvailable())return NextResponse.json({error:'Production Gemini is not enabled. Configure paid Gemini for an adults-only Forum; OpenAI fallback is available only after Gemini is enabled.'},{status:503});
  let body:unknown;
  try{
    body=await request.json();
  }catch{
    return NextResponse.json({error:'Confirm external processing before starting the AI review.'},{status:400});
  }
  if(!requestSchema.safeParse(body).success){
    return NextResponse.json({error:'Confirm external processing before starting the AI review.'},{status:400});
  }
  try{
    const [quiz]=await db()<SummaryQuiz[]>`
      SELECT id AS quiz_id,current_version AS version,title
      FROM amayo_quizzes
      WHERE id=${id}::uuid AND quiz_type='DAILY' AND status IN ('PUBLISHED','CLOSED')
    `;
    if(!quiz)return NextResponse.json({error:'Daily quiz not found or is not available for review.'},{status:404});

    const claimed=await claimPendingSubmissions(id);
    const markingResults=await Promise.all(claimed.map(submission=>
      processSubmission(submission,session.userId)
    ));
    const [progress]=await db()<{
      submission_count:string|number;
      outstanding_count:string|number;
      pending_ai_count:string|number;
    }[]>`
      SELECT count(DISTINCT s.id) AS submission_count,
        count(DISTINCT s.id) FILTER(
          WHERE s.reviewed_at IS NULL AND s.ai_review_status<>'COMPLETED'
        ) AS outstanding_count,
        count(DISTINCT s.id) FILTER(
          WHERE s.ai_consent_at IS NOT NULL
            AND s.ai_review_status IN ('PENDING','FAILED','PROCESSING')
            AND s.ai_review_attempts<3
        ) AS pending_ai_count
      FROM amayo_quiz_submissions s
      WHERE s.quiz_id=${id}::uuid AND s.version=${quiz.version}
    `;
    const outstanding=Number(progress?.outstanding_count||0);
    let summaryResult:Awaited<ReturnType<typeof generateSummary>>|null=null;
    if(Number(progress?.submission_count||0)>0&&outstanding===0){
      summaryResult=await generateSummary(quiz,session.userId);
    }
    const completed=markingResults.filter(status=>status==='COMPLETED').length;
    const failed=markingResults.filter(status=>status==='FAILED').length;
    const pendingAi=Number(progress?.pending_ai_count||0);
    const reply=summaryResult?.ok
      ?`Reviewed ${completed} submission${completed===1?'':'s'} now. The current top three are ready below.`
      :outstanding
        ?`Reviewed ${completed} submission${completed===1?'':'s'} now. ${outstanding} submission${outstanding===1?' still needs':'s still need'} marking before I can give a complete top-three ranking. Some answers may require the master’s manual review.`
        :summaryResult&&!summaryResult.ok
          ?`The marks are saved, but I could not create the top-three explanation: ${summaryResult.error}`
          :'All submitted answers are already marked. I could not start a new top-three explanation because another review may be in progress.';

    await db()`
      INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data)
      VALUES(${session.userId},'AI_DAILY_BATCH_REVIEW_REQUESTED','quiz',${id}::uuid,
        ${JSON.stringify({version:quiz.version,claimed:claimed.length,completed,failed,pendingAi,
          summaryCreated:Boolean(summaryResult?.ok),providers:getConfiguredAiProviders().map(provider=>provider.name)})}::jsonb)
    `;
    return NextResponse.json({
      ok:true,
      reply,
      completed,
      failed,
      pendingAi,
      summary:summaryResult?.ok?summaryResult.summary:null,
      summaryProvider:summaryResult?.ok?summaryResult.provider:null,
      summaryModel:summaryResult?.ok?summaryResult.model:null,
      leaderboard:summaryResult?.ok?summaryResult.leaderboard:null
    },{headers:{'Cache-Control':'no-store'}});
  }catch(error){
    console.error('On-demand daily AI review failed',error);
    return NextResponse.json({error:'Could not complete the on-demand AI review.'},{status:500});
  }
}
