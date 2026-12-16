import {NextResponse} from 'next/server';
import {z} from 'zod';
import {getSession} from '@/lib/auth';
import {db} from '@/lib/db';
import {discussionModerationSchema} from '@/lib/discussion';

type RouteContext={params:Promise<{id:string}>};

export async function PATCH(request:Request,{params}:RouteContext){
  const session=await getSession();
  if(!session||session.role!=='ADMIN')return NextResponse.json({error:'Forbidden'},{status:403});
  const {id}=await params;
  if(!z.string().uuid().safeParse(id).success)return NextResponse.json({error:'Discussion item not found.'},{status:404});
  let body:unknown;
  try{
    body=await request.json();
  }catch{
    return NextResponse.json({error:'Choose a valid moderation action.'},{status:400});
  }
  const parsed=discussionModerationSchema.safeParse(body);
  if(!parsed.success)return NextResponse.json({error:'Choose a valid moderation action.'},{status:400});
  try{
    const result=await db().begin(async tx=>{
      let entityId:string;
      let topicId:string;
      if(parsed.data.targetType==='topic'){
        const [topic]=await tx`
          UPDATE amayo_discussion_topics SET status=${parsed.data.status}
          WHERE id=${id}::uuid RETURNING id
        `;
        if(!topic)return null;
        entityId=topic.id;
        topicId=topic.id;
      }else{
        const [reply]=await tx`
          UPDATE amayo_discussion_replies SET status=${parsed.data.status}
          WHERE id=${id}::uuid RETURNING id,topic_id
        `;
        if(!reply)return null;
        entityId=reply.id;
        topicId=reply.topic_id;
      }
      await tx`
        INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data)
        VALUES(${session.userId},'DISCUSSION_CONTENT_MODERATED',${`discussion_${parsed.data.targetType}`},${entityId},
          ${JSON.stringify({topicId,status:parsed.data.status})}::jsonb)
      `;
      return {id:entityId,topicId};
    });
    if(!result)return NextResponse.json({error:'Discussion item not found.'},{status:404});
    return NextResponse.json({ok:true});
  }catch(error){
    console.error('Discussion moderation failed',error);
    return NextResponse.json({error:'Could not update the discussion status.'},{status:500});
  }
}
