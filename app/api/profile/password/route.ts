import {NextResponse} from 'next/server';
import bcrypt from 'bcryptjs';
import {getSession,createSession} from '@/lib/auth';
import {db} from '@/lib/db';
import {passwordChangeSchema} from '@/lib/password';

export async function PATCH(request:Request){
  const session=await getSession();
  if(!session)return NextResponse.json({error:'Sign in again before changing your password.'},{status:401,headers:{'Cache-Control':'no-store'}});
  let body:unknown;
  try{
    body=await request.json();
  }catch{
    return NextResponse.json({error:'Enter your current and new password.'},{status:400});
  }
  const parsed=passwordChangeSchema.safeParse(body);
  if(!parsed.success)return NextResponse.json({error:'Use a different new password with at least 10 characters and no more than 72 UTF-8 bytes.'},{status:400});

  try{
    const result=await db().begin(async tx=>{
      const [user]=await tx`
        SELECT password_hash,session_version FROM amayo_users
        WHERE id=${session.userId} AND status='ACTIVE' FOR UPDATE
      `;
      if(!user)return {kind:'inactive' as const};
      if(!(await bcrypt.compare(parsed.data.currentPassword,user.password_hash)))return {kind:'incorrect' as const};
      const passwordHash=await bcrypt.hash(parsed.data.newPassword,12);
      const [updated]=await tx`
        UPDATE amayo_users SET password_hash=${passwordHash},
          session_version=session_version+1,updated_at=now()
        WHERE id=${session.userId}
        RETURNING session_version
      `;
      await tx`
        INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data)
        VALUES(${session.userId},'PASSWORD_CHANGED','user',${session.userId},
          ${JSON.stringify({sessionsRevoked:true})}::jsonb)
      `;
      return {kind:'changed' as const,sessionVersion:updated.session_version};
    });
    if(result.kind==='inactive')return NextResponse.json({error:'This account is inactive.'},{status:403});
    if(result.kind==='incorrect')return NextResponse.json({error:'Your current password is incorrect.'},{status:401});
    await createSession({...session,sessionVersion:result.sessionVersion});
    return NextResponse.json({ok:true,message:'Password changed. Other active sessions have been signed out.'},{headers:{'Cache-Control':'no-store'}});
  }catch(error){
    console.error('Password change failed',error);
    return NextResponse.json({error:'Could not change your password.'},{status:500});
  }
}
