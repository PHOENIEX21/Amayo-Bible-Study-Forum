import Link from 'next/link';
import DiscussionModeration from '@/components/DiscussionModeration';
import type {DiscussionReply,DiscussionTopic} from '@/components/DiscussionBoard';
import {requireAdmin} from '@/lib/access';
import {db} from '@/lib/db';

export const dynamic='force-dynamic';

type ModerationRow={
  id:string;
  title:string;
  body:string;
  status:'VISIBLE'|'HIDDEN';
  author_name:string;
  created_at:Date|string;
  replies:Array<DiscussionReply&{status:'VISIBLE'|'HIDDEN'}>|string;
};

export default async function DiscussionModerationPage(){
  await requireAdmin();
  const rows=await db()<ModerationRow[]>`
    SELECT t.id,t.title,t.body,t.status,t.created_at,u.full_name AS author_name,
      COALESCE(jsonb_agg(jsonb_build_object(
        'id',r.id,'body',r.body,'status',r.status,'createdAt',r.created_at,'authorName',ru.full_name
      ) ORDER BY r.created_at) FILTER(WHERE r.id IS NOT NULL),'[]'::jsonb) AS replies
    FROM amayo_discussion_topics t
    JOIN amayo_users u ON u.id=t.author_id
    LEFT JOIN amayo_discussion_replies r ON r.topic_id=t.id
    LEFT JOIN amayo_users ru ON ru.id=r.author_id
    GROUP BY t.id,u.full_name
    ORDER BY t.created_at DESC
    LIMIT 100
  `;
  const topics=rows.map(row=>({
    id:row.id,
    title:row.title,
    body:row.body,
    status:row.status,
    authorName:row.author_name,
    createdAt:new Date(row.created_at).toISOString(),
    replies:(typeof row.replies==='string'?JSON.parse(row.replies):row.replies).map((reply:DiscussionReply&{status:'VISIBLE'|'HIDDEN'})=>({
      ...reply,
      createdAt:new Date(reply.createdAt).toISOString()
    }))
  }));
  return <main className="shell page">
    <header className="page-head"><div><span className="eyebrow" style={{color:'#946e28'}}>Administration</span><h1>Moderate discussions</h1><p>Hide inappropriate topics or replies from members. Hidden content can be restored later and all actions are audited.</p></div><Link className="button-outline" href="/discussions">Back to discussions</Link></header>
    <DiscussionModeration topics={topics} timeZone={process.env.FORUM_TIMEZONE||'Africa/Lagos'}/>
  </main>;
}
