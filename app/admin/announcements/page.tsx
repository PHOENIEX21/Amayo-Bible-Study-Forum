import Link from 'next/link';
import AnnouncementManager,{type Announcement} from '@/components/AnnouncementManager';
import {requireAdmin} from '@/lib/access';
import {db} from '@/lib/db';

export const dynamic='force-dynamic';

type AnnouncementRow={
  id:string;
  title:string;
  body:string;
  status:'PUBLISHED'|'ARCHIVED';
  published_at:Date|string;
};

export default async function AdminAnnouncementsPage(){
  await requireAdmin();
  const rows=await db()<AnnouncementRow[]>`
    SELECT id,title,body,status,published_at
    FROM amayo_announcements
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
    <header className="page-head"><div><span className="eyebrow" style={{color:'#946e28'}}>Administration</span><h1>Forum announcements</h1><p>Publish updates for signed-in members. Archive notices when they are no longer current.</p></div><Link className="button-outline" href="/announcements">Member view</Link></header>
    <AnnouncementManager announcements={announcements} timeZone={process.env.FORUM_TIMEZONE||'Africa/Lagos'} canManage/>
  </main>;
}
