import {NextResponse} from 'next/server';
import {z} from 'zod';
import {getSession} from '@/lib/auth';
import {db} from '@/lib/db';
import {discussionTopicSchema} from '@/lib/discussion';

export async function POST(request:Request){
  const session=await getSession();
  if(!session)return NextResponse.json({error:'Sign in to start a discussion.'},{status:401});
  let body:unknown;
  try{
    body=await request.json();
  }catch{
    return NextResponse.json({error:'Enter a valid discussion title and message.'},{status:400});
  }
  const parsed=discussionTopicSchema.safeParse(body);
  if(!parsed.success)return NextResponse.json({error:'Titles must be 3–140 characters and messages 2–5000 characters.'},{status:400});
  try{
    const topic=await db().begin(async tx=>{
      const [created]=await tx`
        INSERT INTO amayo_discussion_topics(author_id,title,body)
        VALUES(${session.userId},${parsed.data.title},${parsed.data.body})
        RETURNING id
      `;
      await tx`
        INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data)
        VALUES(${session.userId},'DISCUSSION_TOPIC_CREATED','discussion_topic',${created.id},
          ${JSON.stringify({titleLength:parsed.data.title.length,bodyLength:parsed.data.body.length})}::jsonb)
      `;
      return created;
    });
    return NextResponse.json({ok:true,id:topic.id},{status:201});
  }catch(error){
    console.error('Discussion topic creation failed',error);
    return NextResponse.json({error:'Could not create the discussion.'},{status:500});
  }
}
