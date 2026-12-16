import {SignJWT,jwtVerify} from 'jose';
import {cookies} from 'next/headers';
import {db} from '@/lib/db';
import {isCurrentSessionVersion} from '@/lib/session-version';

const COOKIE_NAME='amayo_session';
export type Session={userId:string;role:'PARTICIPANT'|'ADMIN';email:string;name:string;sessionVersion:number};

function signingKey(){
  const secret=(process.env.SESSION_SECRET||'').trim();
  if(secret.length<32)throw new Error('SESSION_SECRET must contain at least 32 characters.');
  return new TextEncoder().encode(secret);
}

export function assertSessionSecret(){
  signingKey();
}

export async function createSession(session:Session){
  const token=await new SignJWT(session)
    .setProtectedHeader({alg:'HS256'})
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(signingKey());
  (await cookies()).set(COOKIE_NAME,token,{
    httpOnly:true,
    sameSite:'lax',
    secure:process.env.NODE_ENV==='production',
    path:'/',
    maxAge:60*60*24*7
  });
}

export async function getSession():Promise<Session|null>{
  const token=(await cookies()).get(COOKIE_NAME)?.value;
  if(!token)return null;
  let payload;
  try{
    ({payload}=await jwtVerify(token,signingKey()));
  }catch{
    return null;
  }
  if(typeof payload.userId!=='string')return null;
  const [user]=await db()`SELECT id,email,full_name,role,session_version FROM amayo_users WHERE id=${payload.userId} AND status='ACTIVE'`;
  if(!user||(user.role!=='PARTICIPANT'&&user.role!=='ADMIN'))return null;
  if(!isCurrentSessionVersion(payload.sessionVersion,user.session_version))return null;
  return {userId:user.id,email:user.email,name:user.full_name,role:user.role,sessionVersion:user.session_version};
}

export async function clearSession(){
  (await cookies()).delete(COOKIE_NAME);
}
