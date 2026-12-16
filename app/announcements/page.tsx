import AnnouncementManager,{type Announcement} from '@/components/AnnouncementManager';
import Link from 'next/link';
import {requireUser} from '@/lib/access';
import {db} from '@/lib/db';

export const dynamic='force-dynamic';

type AnnouncementRow={
  id:string;
  title:string;
  body:string;
  status:'PUBLISHED'|'ARCHIVED';
  published_at:Date|string;
};

export default async function AnnouncementsPage(){
  const session=await requireUser();
  const rows=await db()<AnnouncementRow[]>`
    SELECT id,title,body,status,published_at
    FROM amayo_announcements
    WHERE status='PUBLISHED'
    ORDER BY published_at DESC
    LIMIT 100
  `;
  const announcements:Announcement[]=rows.map(row=>({
    id:row.id,
    title:row.title,
    body:row.body,
    status:row.status,
    publishedAt:new Date(row.published_at).toISOString()
  }));
  return <main className="shell page">
    <header className="page-head"><div><span className="eyebrow" style={{color:'#946e28'}}>Forum updates</span><h1>Announcements</h1><p>Updates and information from the Forum team.</p></div>{session.role==='ADMIN'&&<Link className="button-outline" href="/admin/announcements">Manage announcements</Link>}</header>
    <AnnouncementManager announcements={announcements} timeZone={process.env.FORUM_TIMEZONE||'Africa/Lagos'} canManage={false}/>
  </main>;
}
