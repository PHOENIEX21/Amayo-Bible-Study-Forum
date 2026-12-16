import {NextResponse} from 'next/server';
import {getSession} from '@/lib/auth';
import {db} from '@/lib/db';
import {announcementSchema} from '@/lib/announcements';

export async function POST(request:Request){
  const session=await getSession();
  if(!session||session.role!=='ADMIN')return NextResponse.json({error:'Forbidden'},{status:403});
  let body:unknown;
  try{
    body=await request.json();
  }catch{
    return NextResponse.json({error:'Enter a valid announcement.'},{status:400});
  }
  const parsed=announcementSchema.safeParse(body);
  if(!parsed.success)return NextResponse.json({error:'Titles must be 3–140 characters and messages 2–5000 characters.'},{status:400});
  try{
    const announcement=await db().begin(async tx=>{
      const [created]=await tx`
        INSERT INTO amayo_announcements(created_by,title,body)
        VALUES(${session.userId},${parsed.data.title},${parsed.data.body})
        RETURNING id,published_at
      `;
      await tx`
        INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data)
        VALUES(${session.userId},'ANNOUNCEMENT_PUBLISHED','announcement',${created.id},
          ${JSON.stringify({titleLength:parsed.data.title.length,bodyLength:parsed.data.body.length})}::jsonb)
      `;
      return created;
    });
    return NextResponse.json({ok:true,id:announcement.id},{status:201});
  }catch(error){
    console.error('Announcement publishing failed',error);
    return NextResponse.json({error:'Could not publish the announcement.'},{status:500});
  }
}
