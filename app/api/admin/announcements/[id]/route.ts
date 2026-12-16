import {NextResponse} from 'next/server';
import {z} from 'zod';
import {getSession} from '@/lib/auth';
import {db} from '@/lib/db';
import {announcementStatusSchema} from '@/lib/announcements';

type RouteContext={params:Promise<{id:string}>};

export async function PATCH(request:Request,{params}:RouteContext){
  const session=await getSession();
  if(!session||session.role!=='ADMIN')return NextResponse.json({error:'Forbidden'},{status:403});
  const {id}=await params;
  if(!z.string().uuid().safeParse(id).success)return NextResponse.json({error:'Announcement not found.'},{status:404});
  let body:unknown;
  try{
    body=await request.json();
  }catch{
    return NextResponse.json({error:'Choose a valid announcement status.'},{status:400});
  }
  const parsed=announcementStatusSchema.safeParse(body);
  if(!parsed.success)return NextResponse.json({error:'Choose a valid announcement status.'},{status:400});
  try{
    const result=await db().begin(async tx=>{
      const [announcement]=await tx`
        UPDATE amayo_announcements
        SET status=${parsed.data.status},
          archived_at=CASE WHEN ${parsed.data.status}='ARCHIVED' THEN COALESCE(archived_at,now()) ELSE NULL END
        WHERE id=${id}::uuid
        RETURNING id,status
      `;
      if(!announcement)return null;
      await tx`
        INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data)
        VALUES(${session.userId},'ANNOUNCEMENT_STATUS_CHANGED','announcement',${announcement.id},
          ${JSON.stringify({status:announcement.status})}::jsonb)
      `;
      return announcement;
    });
    if(!result)return NextResponse.json({error:'Announcement not found.'},{status:404});
    return NextResponse.json({ok:true,status:result.status});
  }catch(error){
    console.error('Announcement status update failed',error);
    return NextResponse.json({error:'Could not update the announcement.'},{status:500});
  }
}
