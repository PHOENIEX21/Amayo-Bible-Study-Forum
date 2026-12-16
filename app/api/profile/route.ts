import {NextResponse} from 'next/server';
import {z} from 'zod';
import {getSession} from '@/lib/auth';
import {db} from '@/lib/db';

const schema=z.object({
  fullName:z.string().trim().min(2).max(100),
  phone:z.string().trim().max(30).optional().or(z.literal('')),
  profilePhotoUrl:z.string().trim().url().max(500).optional().or(z.literal('')),
  privacyAccepted:z.literal(true)
});

export async function GET(){
  const session=await getSession();
  if(!session)return NextResponse.json({error:'Unauthorized'},{status:401});
  const [profile]=await db()`
    SELECT full_name,email,phone,profile_photo_url,status,registered_at,privacy_accepted_at
    FROM amayo_users WHERE id=${session.userId}
  `;
  if(!profile)return NextResponse.json({error:'Profile not found'},{status:404});
  return NextResponse.json({fullName:profile.full_name,email:profile.email,phone:profile.phone||'',profilePhotoUrl:profile.profile_photo_url||'',active:profile.status==='ACTIVE',registeredAt:profile.registered_at,privacyAccepted:Boolean(profile.privacy_accepted_at)});
}

export async function PATCH(request:Request){
  const session=await getSession();
  if(!session)return NextResponse.json({error:'Unauthorized'},{status:401});
  try{
    const data=schema.parse(await request.json());
    const [updated]=await db().begin(async tx=>{
      const [profile]=await tx`
        UPDATE amayo_users SET full_name=${data.fullName},phone=${data.phone||null},
          profile_photo_url=${data.profilePhotoUrl||null},privacy_accepted_at=COALESCE(privacy_accepted_at,now()),updated_at=now()
        WHERE id=${session.userId} AND status='ACTIVE'
        RETURNING id,email,full_name
      `;
      if(!profile)return [];
      await tx`
        INSERT INTO amayo_audit_events(actor_id,action,entity,entity_id,new_data)
        VALUES(${session.userId},'PROFILE_UPDATED','participant',${session.userId},
          ${JSON.stringify({fullName:data.fullName,hasPhone:Boolean(data.phone),hasPhoto:Boolean(data.profilePhotoUrl)})}::jsonb)
      `;
      return [profile];
    });
    if(!updated)return NextResponse.json({error:'This profile is inactive or unavailable.'},{status:403});
    return NextResponse.json({ok:true});
  }catch(error){
    if(error instanceof z.ZodError)return NextResponse.json({error:'Check the profile fields and accept the privacy notice.'},{status:400});
    console.error('Profile update failed',error);
    return NextResponse.json({error:'Could not update profile.'},{status:500});
  }
}
