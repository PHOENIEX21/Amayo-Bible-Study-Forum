import Link from 'next/link';
import {redirect} from 'next/navigation';
import {getSession} from '@/lib/auth';
import {db} from '@/lib/db';
import {formatPublicName} from '@/lib/participation';
import {formatParticipantText} from '@/lib/readable-text';

export const dynamic='force-dynamic';

type DailyStandingRow={
  quiz_id:string;
  title:string;
  closing_at:Date|string;
  timezone:string;
  submission_id:string;
  participant_id:string;
  full_name:string;
  profile_photo_url:string|null;
  total_marks:string|number;
  maximum_marks:string|number;
  place:number;
};

type DailyEntry=Omit<DailyStandingRow,'quiz_id'|'title'|'closing_at'|'timezone'>;

function formatMarks(value:number){
  return value.toLocaleString('en-NG',{maximumFractionDigits:2});
}

export default async function DailyLeaderboardPage(){
  const session=await getSession();
  if(!session)redirect('/login');
  const rows=await db()<DailyStandingRow[]>`
    WITH eligible_quizzes AS (
      SELECT q.id,q.title,q.closing_at,q.timezone
      FROM amayo_quizzes q
      WHERE q.quiz_type='DAILY'
        AND q.status IN ('PUBLISHED','CLOSED')
        AND COALESCE(q.result_release_at,q.closing_at)<=now()
        AND EXISTS(SELECT 1 FROM amayo_quiz_submissions s WHERE s.quiz_id=q.id)
        AND NOT EXISTS(
          SELECT 1 FROM amayo_quiz_submissions s
          WHERE s.quiz_id=q.id AND s.reviewed_at IS NULL
        )
    ), scores AS (
      SELECT q.id AS quiz_id,q.title,q.closing_at,q.timezone,
        s.id AS submission_id,s.participant_id,u.full_name,u.profile_photo_url,s.admin_place,
        SUM(COALESCE(a.marks_awarded,0))::numeric AS total_marks,
        SUM(x.maximum_marks)::numeric AS maximum_marks
      FROM eligible_quizzes q
      JOIN amayo_quiz_submissions s ON s.quiz_id=q.id
      JOIN amayo_users u ON u.id=s.participant_id
      JOIN amayo_quiz_answers a ON a.submission_id=s.id
      JOIN amayo_quiz_questions x
        ON x.quiz_id=a.quiz_id AND x.version=a.version AND x.id=a.question_id
      GROUP BY q.id,q.title,q.closing_at,q.timezone,s.id,s.participant_id,u.full_name,u.profile_photo_url,s.admin_place
    ), ranked AS (
      SELECT *,ROW_NUMBER() OVER(
        PARTITION BY quiz_id
        ORDER BY COALESCE(admin_place,1000000),total_marks DESC,full_name
      ) AS place
      FROM scores
    )
    SELECT quiz_id,title,closing_at,timezone,submission_id,participant_id,full_name,profile_photo_url,
      total_marks,maximum_marks,place::int AS place
    FROM ranked ORDER BY closing_at DESC,place,full_name
  `;
  const dailyResults=new Map<string,{title:string;closingAt:Date|string;timezone:string;entries:DailyEntry[]}>();
  const members=new Map<string,{fullName:string;daysParticipated:number;wins:number;totalMarks:number;maximumMarks:number;participationDates:Set<string>}>();
  for(const row of rows){
    const daily=dailyResults.get(row.quiz_id)||{title:row.title,closingAt:row.closing_at,timezone:row.timezone,entries:[]};
    daily.entries.push({
      submission_id:row.submission_id,
      participant_id:row.participant_id,
      full_name:row.full_name,
      profile_photo_url:row.profile_photo_url,
      total_marks:row.total_marks,
      maximum_marks:row.maximum_marks,
      place:row.place
    });
    dailyResults.set(row.quiz_id,daily);
    const member=members.get(row.participant_id)||{
      fullName:row.full_name,
      daysParticipated:0,
      wins:0,
      totalMarks:0,
      maximumMarks:0,
      participationDates:new Set<string>()
    };
    member.daysParticipated+=1;
    member.participationDates.add(new Intl.DateTimeFormat('en-CA',{
      timeZone:row.timezone,year:'numeric',month:'2-digit',day:'2-digit'
    }).format(new Date(row.closing_at)));
    if(row.place===1)member.wins+=1;
    member.totalMarks+=Number(row.total_marks);
    member.maximumMarks+=Number(row.maximum_marks);
    members.set(row.participant_id,member);
  }
  const consistency=Array.from(members.entries()).map(([participantId,member])=>({
    participantId,
    ...member,
    participationDates:Array.from(member.participationDates).sort(),
    accuracy:member.maximumMarks?member.totalMarks/member.maximumMarks:0
  })).sort((a,b)=>b.wins-a.wins||b.daysParticipated-a.daysParticipated||b.accuracy-a.accuracy||a.fullName.localeCompare(b.fullName));
  let currentPlace=0;
  let previousKey='';
  const consistencyRows=consistency.map((member,index)=>{
    const key=`${member.wins}:${member.daysParticipated}:${member.accuracy}`;
    if(key!==previousKey)currentPlace=index+1;
    previousKey=key;
    return {...member,place:currentPlace};
  });
  const quizzes=Array.from(dailyResults.values());

  return <main className="shell page">
    <header className="page-head"><div><span className="eyebrow" style={{color:'#946e28'}}>Participant standings</span><h1>Daily consistency leaderboard</h1><p>Released daily quiz results are visible to signed-in participants. Names are shortened for privacy; unmarked or unreleased days are not shown.</p></div><Link className="button-outline" href="/participant">Back to quizzes</Link></header>
    {consistencyRows.length>0?<section className="panel result-leaderboard" aria-labelledby="consistency-title">
      <div className="leaderboard-heading"><div><h2 id="consistency-title">Overall daily consistency</h2><p>Ranked by daily wins, then days participated and average score.</p></div></div>
      <ol className="leaderboard-list">{consistencyRows.map(member=><li className={`leaderboard-entry${member.place===1?' is-winner':''}`} key={member.participantId}>
        <span className="leaderboard-place">{member.place===1?'Top participant':`#${member.place}`}</span>
        <span className="leaderboard-name">{formatPublicName(member.fullName)} · {member.wins} win{member.wins===1?'':'s'} · {member.daysParticipated} day{member.daysParticipated===1?'':'s'}<small className="consistency-dates">Participation dates: {member.participationDates.join(', ')}</small></span>
        <strong>{member.maximumMarks?`${(member.accuracy*100).toLocaleString('en-NG',{maximumFractionDigits:1})}%`:''}</strong>
      </li>)}</ol>
    </section>:<section className="empty-state"><h2>No released daily standings yet</h2><p>Daily results appear here after the release time and once every submission for that day has been marked.</p></section>}
    {quizzes.map((quiz,index)=>{
      const winners=quiz.entries.filter(entry=>entry.place===1).length;
      return <section className="panel result-leaderboard" key={`${quiz.title}-${index}`}>
        <div className="leaderboard-heading"><div><h2>{formatParticipantText(quiz.title)}</h2><p>{new Intl.DateTimeFormat('en-NG',{dateStyle:'long',timeZone:quiz.timezone}).format(new Date(quiz.closingAt))} · {quiz.entries.length} marked submission{quiz.entries.length===1?'':'s'}</p></div><span className="status published">{winners>1?'JOINT WINNERS':'WINNER'}</span></div>
        <ol className="leaderboard-list">{quiz.entries.map(entry=><li className={`leaderboard-entry${entry.place===1?' is-winner':''}`} key={entry.submission_id}>
          <span className="leaderboard-place">{entry.place===1?(winners>1?'Joint winner':'Winner'):`#${entry.place}`}</span>
          <span className="leaderboard-winner">
            {entry.profile_photo_url&&<img className="leaderboard-avatar" src={entry.profile_photo_url} alt="" loading="lazy"/>}
            <span className="leaderboard-name">{entry.place===1?entry.full_name:formatPublicName(entry.full_name)}</span>
            {entry.place===1&&<span className="winner-badge">Winner</span>}
          </span>
          <strong>{formatMarks(Number(entry.total_marks))} / {formatMarks(Number(entry.maximum_marks))}</strong>
        </li>)}</ol>
      </section>;
    })}
  </main>;
}
