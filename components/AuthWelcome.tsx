import Image from 'next/image';

export default function AuthWelcome({title,description}:{title:string;description:string}){
  return <aside className="auth-welcome">
    <span className="eyebrow">Amayo Bible Study Forum</span>
    <h2>{title}</h2>
    <p>{description}</p>
    <figure className="auth-founder">
      <div className="auth-founder-wash" aria-hidden="true"/>
      <Image src="/brand/forum-founder.png" alt="Amayo Forum founder reading" fill sizes="(max-width: 760px) 60vw, 32vw" className="auth-founder-image"/>
      <figcaption><span>Study · Reflect · Grow</span></figcaption>
    </figure>
  </aside>;
}
