import {NextResponse} from 'next/server';
import {getSession,type Session} from '@/lib/auth';

type AdminApiSessionResult=
  |{session:Session;response:null}
  |{session:null;response:NextResponse};

export async function getAdminApiSession():Promise<AdminApiSessionResult>{
  const session=await getSession();
  if(!session){
    return {
      session:null,
      response:NextResponse.json({error:'Sign in as an administrator to manage quiz drafts.'},{status:401})
    };
  }
  if(session.role!=='ADMIN'){
    return {
      session:null,
      response:NextResponse.json({error:'Only administrator accounts can manage quiz drafts.'},{status:403})
    };
  }
  return {session,response:null};
}
