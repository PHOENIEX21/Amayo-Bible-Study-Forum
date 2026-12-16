import {redirect} from 'next/navigation';
import {getSession} from '@/lib/auth';
import {db} from '@/lib/db';
import ProfileEditor from '@/components/ProfileEditor';
import PasswordChangeForm from '@/components/PasswordChangeForm';

export const dynamic='force-dynamic';
export default async function ProfilePage(){
  const session=await getSession();
  if(!session)redirect('/login');
  const [profile]=await db()`
    SELECT full_name,email,phone,profile_photo_url,status,registered_at,privacy_accepted_at
    FROM amayo_users WHERE id=${session.userId}
  `;
  if(!profile)redirect('/login');
  return <main className="shell page"><header className="page-head"><div><span className="eyebrow" style={{color:'#946e28'}}>Participant profile</span><h1>Your details</h1><p>Manage your contact details, account security and privacy acknowledgement.</p></div><div><b>Account: {profile.status}</b><p>Registered {new Date(profile.registered_at).toLocaleDateString()}</p></div></header>
    <div className="profile-security-layout"><ProfileEditor profile={{fullName:profile.full_name,email:profile.email,phone:profile.phone||'',profilePhotoUrl:profile.profile_photo_url||'',active:profile.status==='ACTIVE',privacyAccepted:Boolean(profile.privacy_accepted_at)}}/><PasswordChangeForm/></div>
  </main>;
}
