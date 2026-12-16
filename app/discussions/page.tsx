import Link from 'next/link';
import DiscussionBoard,{type DiscussionReply,type DiscussionTopic} from '@/components/DiscussionBoard';
import {requireUser} from '@/lib/access';
import {db} from '@/lib/db';

export const dynamic='force-dynamic';

type DiscussionRow={
  id:string;
  title:string;
  body:string;
  author_name:string;
  created_at:Date|string;
  replies:DiscussionReply[]|string;
};

export default async function DiscussionsPage(){
  const session=await requireUser();
  const rows=await db()<DiscussionRow[]>`
    SELECT t.id,t.title,t.body,t.created_at,u.full_name AS author_name,
      COALESCE(jsonb_agg(jsonb_build_object(
        'id',r.id,'body',r.body,'createdAt',r.created_at,'authorName',ru.full_name
      ) ORDER BY r.created_at) FILTER(WHERE r.id IS NOT NULL AND r.status='VISIBLE'),'[]'::jsonb) AS replies
    FROM amayo_discussion_topics t
    JOIN amayo_users u ON u.id=t.author_id
    LEFT JOIN amayo_discussion_replies r ON r.topic_id=t.id
    LEFT JOIN amayo_users ru ON ru.id=r.author_id
    WHERE t.status='VISIBLE'
    GROUP BY t.id,u.full_name
    ORDER BY t.created_at DESC
    LIMIT 50
  `;
  const topics:DiscussionTopic[]=rows.map(row=>({
    id:row.id,
    title:row.title,
    body:row.body,
    authorName:row.author_name,
    createdAt:new Date(row.created_at).toISOString(),
    replies:(typeof row.replies==='string'?JSON.parse(row.replies):row.replies).map((reply:DiscussionReply)=>({
      ...reply,
      createdAt:new Date(reply.createdAt).toISOString()
    }))
  }));
  const timeZone=process.env.FORUM_TIMEZONE||'Africa/Lagos';
  return <main className="shell page">
    <header className="page-head"><div><span className="eyebrow" style={{color:'#946e28'}}>Community</span><h1>Discussions</h1><p>Share questions and reflections with the Forum community.</p></div>{session.role==='ADMIN'&&<Link className="button-outline" href="/admin/discussions">Moderate discussions</Link>}</header>
    <DiscussionBoard topics={topics} timeZone={timeZone}/>
  </main>;
}
