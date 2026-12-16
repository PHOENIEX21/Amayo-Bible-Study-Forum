import {NextResponse} from 'next/server';
import bcrypt from 'bcryptjs';
import {z} from 'zod';
import {db} from '@/lib/db';
import {assertSessionSecret,createSession} from '@/lib/auth';
import {passwordSchema} from '@/lib/password';

const schema=z.object({
  fullName:z.string().trim().min(2).max(100),
  email:z.string().email().max(254),
  phone:z.string().trim().max(30).optional().or(z.literal('')),
  password:passwordSchema,
  privacyAccepted:z.literal(true)
});

export async function POST(request:Request){
  try{
    assertSessionSecret();
    const data=schema.parse(await request.json());
    const email=data.email.trim().toLowerCase();
    const passwordHash=await bcrypt.hash(data.password,12);
    const [created]=await db().begin(async tx=>{
      const [user]=await tx`
        INSERT INTO amayo_users(email,password_hash,full_name,phone,privacy_accepted_at)
        VALUES(${email},${passwordHash},${data.fullName},${data.phone||null},now())
        RETURNING id,email,full_name,role,session_version
      `;
      await tx`
        INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data)
        VALUES(${user.id},'ACCOUNT_CREATED','participant',${user.id},${JSON.stringify({role:user.role,email:user.email})}::jsonb)
      `;
      return [user];
    });
    await createSession({userId:created.id,email:created.email,role:created.role,name:created.full_name,sessionVersion:created.session_version});
    return NextResponse.json({ok:true},{status:201});
  }catch(error){
    if(error instanceof z.ZodError)return NextResponse.json({error:'Check your details. Passwords must have at least 10 characters and no more than 72 UTF-8 bytes.'},{status:400});
    if(typeof error==='object'&&error!==null&&'code'in error&&(error as {code?:string}).code==='23505'){
      return NextResponse.json({error:'An account already exists with this email.'},{status:409});
    }
    console.error('Participant registration failed',error);
    return NextResponse.json({error:'Could not create your account.'},{status:500});
  }
}
