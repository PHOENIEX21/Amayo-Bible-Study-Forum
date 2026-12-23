'use client';

import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {useState} from 'react';

type Role='PARTICIPANT'|'ADMIN'|null;
type SiteNavigationProps={role:Role;signOut:()=>Promise<void>};

const participantLinks=[
  {href:'/participant',label:'My quizzes'},
  {href:'/participant/leaderboard',label:'Daily leaderboard'},
  {href:'/announcements',label:'Announcements'},
  {href:'/discussions',label:'Discussions'},
  {href:'/profile',label:'Profile'}
];

const adminLinks=[
  {href:'/admin/quizzes',label:'Quiz management'},
  {href:'/participant',label:'Take quizzes'},
  {href:'/participant/leaderboard',label:'Daily leaderboard'},
  {href:'/admin/submissions',label:'Submission review'},
  {href:'/admin/participants',label:'Participants'},
  {href:'/announcements',label:'Announcements'},
  {href:'/discussions',label:'Discussions'},
  {href:'/profile',label:'Profile'}
];

const socialLinks=[
  {href:'https://www.facebook.com/profile.php?id=61571328855616',label:'Facebook'},
  {href:'https://www.instagram.com/absf.75?gwpx=aTRuem16dmo0bmpn',label:'Instagram'}
];

export default function SiteNavigation({role,signOut}:SiteNavigationProps){
  const pathname=usePathname();
  const [open,setOpen]=useState(false);
  const links=role==='ADMIN'?adminLinks:role==='PARTICIPANT'?participantLinks:[{href:'/login',label:'Sign in'},{href:'/register',label:'Join the Forum',cta:true}];

  function closeMenu(){
    setOpen(false);
  }

  return <nav className="site-navigation" aria-label="Main navigation">
    <button className="nav-menu-toggle" type="button" aria-expanded={open} aria-controls="site-menu" onClick={()=>setOpen(current=>!current)}><span className="nav-menu-icon" aria-hidden="true"><i/><i/><i/></span><span>{open?'Close':'Menu'}</span></button>
      <div className={`nav-menu-links${open?' is-open':''}`} id="site-menu">
        {links.map(link=><Link key={link.href} className={'cta' in link&&link.cta?'nav-cta':undefined} href={link.href} aria-current={pathname===link.href?'page':undefined} onClick={closeMenu}>{link.label}</Link>)}
        {socialLinks.map(link=><a key={link.href} href={link.href} target="_blank" rel="noreferrer" onClick={closeMenu}>{link.label}</a>)}
        {role&&<form action={signOut} onSubmit={closeMenu}><button className="nav-button" type="submit">Sign out</button></form>}
      </div>
  </nav>;
}
