import {requireAdmin} from '@/lib/access';
import {db} from '@/lib/db';
import ParticipantActions from '@/components/ParticipantActions';

export const dynamic='force-dynamic';
export default async function ParticipantsPage(){
  await requireAdmin();
  const participants=await db()`SELECT id,full_name,email,phone,status,registered_at FROM amayo_users WHERE role='PARTICIPANT' ORDER BY full_name`;
  return <main className="shell page"><header className="page-head"><div><span className="eyebrow" style={{color:'#946e28'}}>Administration</span><h1>Participants</h1><p>Review participant accounts. Deactivation retains the account and its records.</p></div></header>
    {participants.length?<section className="quiz-list">{participants.map((participant:any)=><article className="quiz-row" key={participant.id}><div><span className={`status ${participant.status==='ACTIVE'?'published':'archived'}`}>{participant.status}</span><h2>{participant.full_name}</h2><p>{participant.email} · Registered {new Date(participant.registered_at).toLocaleDateString()}</p></div><ParticipantActions id={participant.id} active={participant.status==='ACTIVE'}/></article>)}</section>:<section className="empty-state"><h2>No participants registered</h2></section>}
  </main>;
}
