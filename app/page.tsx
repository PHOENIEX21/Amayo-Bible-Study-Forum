import Link from 'next/link';
import Image from 'next/image';

export default function Home(){
  return <>
    <main>
      <section className="shell hero">
        <div className="hero-copy"><span className="eyebrow">Faith · learning · community</span><h1>Grow deeper in the Word, together.</h1><p>A welcoming community for thoughtful Bible study, regular quizzes and a closer walk with Scripture.</p><div className="hero-actions"><Link className="button-primary" href="/register">Join the Forum</Link><Link className="button-secondary" href="/login">Member sign in</Link></div><div className="hero-footnote"><span className="hero-footnote-rule" aria-hidden="true"/>Daily · Weekly · Monthly · Annual study</div></div>
        <figure className="founder-portrait"><div className="portrait-backdrop" aria-hidden="true"/><Image src="/brand/forum-founder.png" alt="Amayo Bible Study Forum founder reading" fill priority sizes="(max-width: 760px) 90vw, 48vw" className="founder-image"/><figcaption><span>Our founder</span><strong>A shared commitment to growing in the Word.</strong></figcaption></figure>
      </section>
      <section className="section-band"><div className="shell section"><span className="eyebrow section-eyebrow">The Forum</span><h2>A welcoming place for consistent study.</h2><p className="section-intro">Build a steady rhythm of scripture study with a community that values reflection, fairness and encouragement.</p>
        <div className="feature-grid"><article className="feature"><span className="feature-number">01</span><h3>Regular study</h3><p>Take part in daily, weekly, monthly and annual Bible study quizzes.</p></article><article className="feature"><span className="feature-number">02</span><h3>Clear expectations</h3><p>Read the instructions and schedule before each quiz begins.</p></article><article className="feature"><span className="feature-number">03</span><h3>Thoughtful review</h3><p>Quiz masters review suggested marks before results are approved.</p></article></div>
      </div></section>
    </main>
  </>;
}
