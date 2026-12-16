import Link from 'next/link';
import AuthForm from '@/components/AuthForm';
import AuthWelcome from '@/components/AuthWelcome';

export default function LoginPage(){
  return <main className="shell auth-page"><AuthWelcome title="A thoughtful place to return to." description="Pick up your Bible study journey with a community centered on faith, reflection and shared learning."/><section className="auth-card"><span className="eyebrow form-eyebrow">Member access</span><h1>Welcome back</h1><p>Sign in to continue with the Forum.</p><AuthForm mode="login"/><p className="auth-switch">New to the Forum? <Link href="/register">Create an account</Link></p></section></main>;
}
