import {NextResponse} from 'next/server';
import bcrypt from 'bcryptjs';
import {createHmac} from 'node:crypto';
import {z} from 'zod';
import {db} from '@/lib/db';
import {createSession} from '@/lib/auth';

const schema=z.object({email:z.string().email(),password:z.string().min(1).max(128)});

export async function POST(request:Request){
  try{
    const data=schema.parse(await request.json());
    const email=data.email.trim().toLowerCase();
    const identifier=createHmac('sha256',process.env.SESSION_SECRET||'').update(email).digest('hex');
    const [rateLimit]=await db()`SELECT blocked_until FROM amayo_login_failures WHERE identifier_hash=${identifier}`;
    if(rateLimit?.blocked_until&&new Date(rateLimit.blocked_until)>new Date()){
      return NextResponse.json({error:'Too many sign-in attempts. Try again in 15 minutes.'},{status:429,headers:{'Cache-Control':'no-store'}});
    }
    const [user]=await db()`SELECT id,email,password_hash,full_name,role,status,session_version FROM amayo_users WHERE email=${email}`;
    if(!user||!(await bcrypt.compare(data.password,user.password_hash))){
      await db()`
        INSERT INTO amayo_login_failures(identifier_hash,failed_count,blocked_until)
        VALUES(${identifier},1,NULL)
        ON CONFLICT(identifier_hash) DO UPDATE SET
          failed_count=CASE WHEN amayo_login_failures.updated_at<now()-interval '15 minutes' THEN 1 ELSE amayo_login_failures.failed_count+1 END,
          blocked_until=CASE
            WHEN amayo_login_failures.updated_at<now()-interval '15 minutes' THEN NULL
            WHEN amayo_login_failures.failed_count+1>=5 THEN now()+interval '15 minutes'
            ELSE amayo_login_failures.blocked_until END,
          updated_at=now()
      `;
      return NextResponse.json({error:'Email or password is incorrect.'},{status:401,headers:{'Cache-Control':'no-store'}});
    }
    if(user.status!=='ACTIVE'){
      return NextResponse.json({error:'This account is inactive. Contact an administrator.'},{status:403});
    }
    await db()`DELETE FROM amayo_login_failures WHERE identifier_hash=${identifier}`;
    await createSession({userId:user.id,email:user.email,role:user.role,name:user.full_name,sessionVersion:user.session_version});
    return NextResponse.json({ok:true,role:user.role},{headers:{'Cache-Control':'no-store'}});
  }catch(error){
    if(error instanceof z.ZodError)return NextResponse.json({error:'Enter a valid email address and password.'},{status:400});
    console.error('Amayo sign-in failed',error);
    return NextResponse.json({error:'Could not sign in.'},{status:500});
  }
}
