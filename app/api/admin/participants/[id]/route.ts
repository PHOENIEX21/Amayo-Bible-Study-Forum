import {NextResponse} from 'next/server';
import {z} from 'zod';
import {getSession} from '@/lib/auth';
import {db} from '@/lib/db';

const schema=z.object({active:z.boolean(),reason:z.string().trim().min(3).max(500)});

export async function PATCH(request:Request,{params}:{params:Promise<{id:string}>}){
  const session=await getSession();
  if(!session||session.role!=='ADMIN')return NextResponse.json({error:'Forbidden'},{status:403});
  try{
    const {id}=await params;
    const data=schema.parse(await request.json());
    const result=await db().begin(async tx=>{
      const [user]=await tx`SELECT id,status FROM amayo_users WHERE id=${id}::uuid FOR UPDATE`;
      if(!user)return false;
      const status=data.active?'ACTIVE':'INACTIVE';
      await tx`
        UPDATE amayo_users SET status=${status},deactivated_at=${data.active?null:new Date()},
          deactivated_by=${data.active?null:session.userId},updated_at=now()
        WHERE id=${id}::uuid
      `;
      await tx`
        INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,previous_data,new_data,reason)
        VALUES(${session.userId},${data.active?'PARTICIPANT_ACTIVATED':'PARTICIPANT_DEACTIVATED'},'participant',${id}::uuid,
          ${JSON.stringify({status:user.status})}::jsonb,${JSON.stringify({status})}::jsonb,${data.reason})
      `;
      return true;
    });
    if(!result)return NextResponse.json({error:'Participant not found'},{status:404});
    return NextResponse.json({ok:true});
  }catch(error){
    if(error instanceof z.ZodError)return NextResponse.json({error:'Provide a valid status and a reason.'},{status:400});
    console.error('Participant status change failed',error);
    return NextResponse.json({error:'Could not update participant.'},{status:500});
  }
}
