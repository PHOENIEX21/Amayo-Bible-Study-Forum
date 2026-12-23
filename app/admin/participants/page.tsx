import {requireAdmin} from '@/lib/access';
import {db} from '@/lib/db';
import ParticipantActions from '@/components/ParticipantActions';
import {forumDayLabel} from '@/lib/timezone';

export const dynamic='force-dynamic';
export default async function ParticipantsPage(){
  await requireAdmin();
  const participants=await db()`SELECT id,full_name,email,phone,status,registered_at FROM amayo_users WHERE role='PARTICIPANT' ORDER BY full_name`;
  const participationRows=await db()<{participant_id:string;closing_at:Date|string;timezone:string}[]>`
    SELECT s.participant_id,q.closing_at,q.timezone
    FROM amayo_quiz_submissions s
    JOIN amayo_quizzes q ON q.id=s.quiz_id
    WHERE q.quiz_type='DAILY' AND s.reviewed_at IS NOT NULL
  `;
  const consistency=new Map<string,Set<string>>();
  for(const row of participationRows){
    const dates=consistency.get(row.participant_id)||new Set<string>();
    dates.add(forumDayLabel(row.closing_at,row.timezone));
    consistency.set(row.participant_id,dates);
  }
  return <main className="shell page"><header className="page-head"><div><span className="eyebrow" style={{color:'#946e28'}}>Administration</span><h1>Participants</h1><p>Review participant accounts. Deactivation retains the account and its records.</p></div></header>
    {participants.length?<section className="quiz-list">{participants.map((participant:any)=>{
      const dates=Array.from(consistency.get(participant.id)||[]);
      return <article className="quiz-row" key={participant.id}><div><span className={`status ${participant.status==='ACTIVE'?'published':'archived'}`}>{participant.status}</span><h2>{participant.full_name}</h2><p>{participant.email} · Registered {new Date(participant.registered_at).toLocaleDateString()}</p>{dates.length?<p><b>Daily consistency:</b> {dates.length} day{dates.length===1?'':'s'} · {dates.join(', ')}</p>:<p><b>Daily consistency:</b> No reviewed daily participation yet.</p>}</div><ParticipantActions id={participant.id} active={participant.status==='ACTIVE'}/></article>;
    })}</section>:<section className="empty-state"><h2>No participants registered</h2></section>}
  </main>;
}
