import type {Metadata} from 'next';
import Image from 'next/image';
import Link from 'next/link';
import {cookies} from 'next/headers';
import {getSession} from '@/lib/auth';
import {clearSession} from '@/lib/auth';
import SiteNavigation from '@/components/SiteNavigation';
import './globals.css';

export const metadata:Metadata={
  title:'Amayo Bible Study Forum',
  description:'A welcoming home for Bible study quizzes and community learning.'
};

async function SignOut(){
  'use server';
  await clearSession();
  const {redirect}=await import('next/navigation');
  redirect('/');
}

export default async function RootLayout({children}:{children:React.ReactNode}){
  const session=await getSession();
  const cookieStore=await cookies();
  const hasSession=cookieStore.has('amayo_session');
  return <html lang="en"><body>
    <header className="topbar"><div className="shell topbar-inner">
      <Link href="/" className="brand" aria-label="Amayo Bible Study Forum home"><Image src="/brand/amayo-forum-emblem.png" alt="Amayo Bible Study Forum" width={240} height={94} priority/></Link>
      <SiteNavigation role={session?.role||null} signOut={SignOut}/>
    </div></header>
    {hasSession&&!session?<div className="session-notice" role="status">Your session has expired. Please sign in again.</div>:null}
    {children}
    <footer className="footer"><div className="shell footer-inner"><Image src="/brand/amayo-forum-emblem.png" alt="" width={170} height={66}/><span>Growing in the Word, together.</span><Link href="/privacy">Privacy</Link></div></footer>
  </body></html>;
}
