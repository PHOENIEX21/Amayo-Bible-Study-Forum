import {NextResponse} from 'next/server';
import {db} from '@/lib/db';
import {
  isAiProviderAvailable,
  requestAiMarking,
  requestAiLeaderboardSummary,
  type AiMarkingInput
} from '@/lib/ai-marking';

export const dynamic='force-dynamic';
export const maxDuration=60;

type ClaimedSubmission={id:string;quiz_id:string;version:number;title:string};
type MarkingInputRow={
  question_id:string;
  question_text:string;
  participant_answer:string;
  examiner_answer:string;
  marking_scheme:string;
  marking_notes:string|null;
  maximum_marks:string|number;
};
type SummaryQuiz={id:string;version:number;title:string};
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
type RankedAnswer={
  submissionId:string;
  submittedAt:Date|string;
  hasAiConsent:boolean;
  totalMarks:number;
  maximumMarks:number;
  answers:SummaryAnswerRow[];
};

function cronAuthorized(request:Request){
  const secret=process.env.CRON_SECRET?.trim();
  return Boolean(secret&&request.headers.get('authorization')===`Bearer ${secret}`);
}

async function claimDueSubmissions(){
  return db().begin(async tx=>{
    await tx`
      UPDATE amayo_quiz_submissions s
      SET ai_review_status='FAILED',ai_review_started_at=NULL,
        ai_review_error='Automatic marking stopped after the maximum attempts. Master review is required.'
      FROM amayo_quizzes q
      WHERE q.id=s.quiz_id AND q.closing_at<=now()
        AND s.ai_review_status='PROCESSING' AND s.ai_review_attempts>=3
        AND s.ai_review_started_at<now()-interval '10 minutes'
    `;
    return tx<ClaimedSubmission[]>`
      WITH candidates AS (
        SELECT s.id,s.quiz_id,s.version
        FROM amayo_quiz_submissions s
        JOIN amayo_quizzes q ON q.id=s.quiz_id
        WHERE q.status IN ('PUBLISHED','CLOSED') AND q.closing_at<=now()
          AND s.ai_consent_at IS NOT NULL AND s.ai_review_attempts<3
          AND (s.ai_review_status IN ('PENDING','FAILED')
            OR (s.ai_review_status='PROCESSING' AND s.ai_review_started_at<now()-interval '10 minutes'))
        ORDER BY s.submitted_at
        FOR UPDATE OF s SKIP LOCKED
        LIMIT 5
      )
      UPDATE amayo_quiz_submissions s
      SET ai_review_status='PROCESSING',ai_review_started_at=now(),
        ai_review_attempts=s.ai_review_attempts+1,ai_review_error=NULL
      FROM candidates c
      JOIN amayo_quizzes q ON q.id=c.quiz_id
      WHERE s.id=c.id
      RETURNING s.id,s.quiz_id,s.version,q.title
    `;
  });
}

async function recordMarkingFailure(submission:ClaimedSubmission,reason:string,provider:string|null){
  await db().begin(async tx=>{
    await tx`
      UPDATE amayo_quiz_submissions
      SET ai_review_status='FAILED',ai_review_started_at=NULL,ai_review_error=${reason.slice(0,500)}
      WHERE id=${submission.id}::uuid AND ai_review_status='PROCESSING'
    `;
    await tx`
      INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data)
      VALUES(NULL,'AI_MARKING_FAILED','quiz_submission',${submission.id}::uuid,
        ${JSON.stringify({quizId:submission.quiz_id,version:submission.version,provider,reason:reason.slice(0,500)})}::jsonb)
    `;
  });
}

async function processSubmission(submission:ClaimedSubmission){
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
    await recordMarkingFailure(submission,'No saved answers were available for AI marking.',null);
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
    console.error('Scheduled AI marking failed',submission.id,result.error);
    await recordMarkingFailure(submission,result.error,result.provider);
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
      VALUES(NULL,'AI_MARKING_COMPLETED','quiz_submission',${submission.id}::uuid,
        ${JSON.stringify({quizId:submission.quiz_id,version:submission.version,provider:result.provider,model:result.model,
          answerCount:result.suggestions.length})}::jsonb)
    `;
  });
  return 'COMPLETED' as const;
}

async function claimSummary(quiz:SummaryQuiz){
  const [claimed]=await db()`
    INSERT INTO amayo_quiz_ai_summaries(quiz_id,version,status,attempts,started_at)
    VALUES(${quiz.id}::uuid,${quiz.version},'PROCESSING',1,now())
    ON CONFLICT(quiz_id,version) DO UPDATE SET
      status='PROCESSING',attempts=amayo_quiz_ai_summaries.attempts+1,
      started_at=now(),error=NULL,updated_at=now()
    WHERE (amayo_quiz_ai_summaries.status='FAILED' AND amayo_quiz_ai_summaries.attempts<3)
      OR (amayo_quiz_ai_summaries.status='PROCESSING'
        AND amayo_quiz_ai_summaries.started_at<now()-interval '10 minutes'
        AND amayo_quiz_ai_summaries.attempts<3)
    RETURNING quiz_id
  `;
  return Boolean(claimed);
}

async function recordSummaryFailure(quiz:SummaryQuiz,reason:string,model:string|null){
  await db()`
    UPDATE amayo_quiz_ai_summaries
    SET status='FAILED',summary=NULL,model=${model},started_at=NULL,
      error=${reason.slice(0,500)},updated_at=now()
    WHERE quiz_id=${quiz.id}::uuid AND version=${quiz.version} AND status='PROCESSING'
  `;
}

async function generateTopThreeSummary(quiz:SummaryQuiz){
  const rows=await db()<SummaryAnswerRow[]>`
    SELECT s.id AS submission_id,s.submitted_at,s.ai_consent_at,
      q.question_text,a.answer_text,q.model_answer,q.marking_scheme,q.marking_notes,
      a.marks_awarded,a.ai_rationale,q.maximum_marks
    FROM amayo_quiz_submissions s
    JOIN amayo_quiz_answers a ON a.submission_id=s.id
    JOIN amayo_quiz_questions q
      ON q.quiz_id=a.quiz_id AND q.version=a.version AND q.id=a.question_id
    WHERE s.quiz_id=${quiz.id}::uuid AND s.version=${quiz.version}
    ORDER BY s.submitted_at,q.order_index
  `;
  const entries=new Map<string,RankedAnswer>();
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
    await recordSummaryFailure(quiz,'No marked submissions were available for the daily summary.',null);
    return false;
  }
  const context=topThree.map(entry=>({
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
    await recordSummaryFailure(quiz,explanation.error,
      explanation.provider&&explanation.model?`${explanation.provider} · ${explanation.model}`:null);
    return false;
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
      WHERE quiz_id=${quiz.id}::uuid AND version=${quiz.version} AND status='PROCESSING'
      RETURNING quiz_id
    `;
    if(!updated)return false;
    await tx`
      INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data)
      VALUES(NULL,'AI_DAILY_TOP_THREE_READY','quiz',${quiz.id}::uuid,
        ${JSON.stringify({version:quiz.version,provider:explanation.provider,model:explanation.model,
          topThreeCount:summary.topThree.length})}::jsonb)
    `;
    return true;
  });
  return saved;
}

export async function GET(request:Request){
  if(!cronAuthorized(request)){
    const status=process.env.CRON_SECRET?.trim()?401:503;
    return NextResponse.json({error:status===401?'Unauthorized schedule request.':'CRON_SECRET is not configured.'},{status});
  }
  if(!isAiProviderAvailable())return NextResponse.json({error:'Production AI is disabled. Configure paid Gemini for an adults-only Forum before enabling OpenAI fallback.'},{status:503});

  await db()`
    UPDATE amayo_quiz_ai_summaries
    SET status='FAILED',started_at=NULL,error='Automatic explanation stopped after the maximum attempts. Master review is required.',updated_at=now()
    WHERE status='PROCESSING' AND attempts>=3 AND started_at<now()-interval '10 minutes'
  `;
  const claimed=await claimDueSubmissions();
  const markingResults=await Promise.all(claimed.map(processSubmission));
  const readyQuizzes=await db()<SummaryQuiz[]>`
    SELECT q.id,q.current_version AS version,q.title
    FROM amayo_quizzes q
    WHERE q.quiz_type='DAILY' AND q.status IN ('PUBLISHED','CLOSED') AND q.closing_at<=now()
      AND EXISTS(SELECT 1 FROM amayo_quiz_submissions s WHERE s.quiz_id=q.id)
      AND NOT EXISTS(
        SELECT 1 FROM amayo_quiz_submissions s
        WHERE s.quiz_id=q.id AND s.reviewed_at IS NULL AND s.ai_review_status<>'COMPLETED'
      )
      AND NOT EXISTS(
        SELECT 1 FROM amayo_quiz_ai_summaries a
        WHERE a.quiz_id=q.id AND a.version=q.current_version
          AND (a.status='COMPLETED'
            OR (a.status='PROCESSING' AND a.started_at>=now()-interval '10 minutes')
            OR a.attempts>=3)
      )
    ORDER BY q.closing_at
    LIMIT 1
  `;
  let summariesCreated=0;
  for(const quiz of readyQuizzes){
    if(!(await claimSummary(quiz)))continue;
    try{
      if(await generateTopThreeSummary(quiz))summariesCreated+=1;
    }catch(error){
      console.error('Scheduled daily top-three summary failed',quiz.id,error);
      await recordSummaryFailure(quiz,'Could not save the AI top-three explanation.',null);
    }
  }
  return NextResponse.json({
    ok:true,
    marked:markingResults.filter(status=>status==='COMPLETED').length,
    failed:markingResults.filter(status=>status==='FAILED').length,
    summariesCreated
  });
}
