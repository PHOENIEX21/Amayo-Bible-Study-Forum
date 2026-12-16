import Link from 'next/link';
import AuthForm from '@/components/AuthForm';
import AuthWelcome from '@/components/AuthWelcome';

export default function RegisterPage(){
  return <main className="shell auth-page"><AuthWelcome title="Your next chapter starts here." description="Join a welcoming circle of readers growing in Scripture through regular study and thoughtful conversation."/><section className="auth-card"><span className="eyebrow form-eyebrow">Become a participant</span><h1>Join the Forum</h1><p>Create your participant account to take part in Bible study quizzes.</p><AuthForm mode="register"/><p className="auth-switch">Already a member? <Link href="/login">Sign in</Link></p></section></main>;
}
