import {NextResponse} from 'next/server';
import {z} from 'zod';
import {getSession} from '@/lib/auth';
import {db} from '@/lib/db';
import {discussionReplySchema} from '@/lib/discussion';

type RouteContext={params:Promise<{id:string}>};

export async function POST(request:Request,{params}:RouteContext){
  const session=await getSession();
  if(!session)return NextResponse.json({error:'Sign in to reply.'},{status:401});
  const {id}=await params;
  if(!z.string().uuid().safeParse(id).success)return NextResponse.json({error:'Discussion not found.'},{status:404});
  let body:unknown;
  try{
    body=await request.json();
  }catch{
    return NextResponse.json({error:'Enter a valid reply.'},{status:400});
  }
  const parsed=discussionReplySchema.safeParse(body);
  if(!parsed.success)return NextResponse.json({error:'Replies must be 2–2000 characters.'},{status:400});
  try{
    const result=await db().begin(async tx=>{
      const [topic]=await tx`
        SELECT id FROM amayo_discussion_topics
        WHERE id=${id}::uuid AND status='VISIBLE' FOR UPDATE
      `;
      if(!topic)return null;
      const [reply]=await tx`
        INSERT INTO amayo_discussion_replies(topic_id,author_id,body)
        VALUES(${id}::uuid,${session.userId},${parsed.data.body})
        RETURNING id
      `;
      await tx`
        INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data)
        VALUES(${session.userId},'DISCUSSION_REPLY_CREATED','discussion_reply',${reply.id},
          ${JSON.stringify({topicId:id,bodyLength:parsed.data.body.length})}::jsonb)
      `;
      return reply;
    });
    if(!result)return NextResponse.json({error:'This discussion is unavailable.'},{status:404});
    return NextResponse.json({ok:true,id:result.id},{status:201});
  }catch(error){
    console.error('Discussion reply creation failed',error);
    return NextResponse.json({error:'Could not add your reply.'},{status:500});
  }
}
