import {requireAdmin} from '@/lib/access';
import QuizEditor from '@/components/QuizEditor';

export default async function NewQuizPage(){
  await requireAdmin();
  return <main className="shell page"><header className="page-head"><div><span className="eyebrow" style={{color:'#946e28'}}>Quiz management</span><h1>Create a quiz</h1><p>Save a draft to preview it before publication. Daily quizzes use one question and examiner answer; other quiz types allow up to 10 questions.</p></div></header><QuizEditor/></main>;
}
