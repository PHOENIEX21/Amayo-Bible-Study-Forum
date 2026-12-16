'use client';

import {useState} from 'react';

type TestResult={
  provider:string;
  model:string;
  suggestion:{suggestedMarks:number;rationale:string;feedback:string};
};

export default function AiMarkingTestButton({available}:{available:boolean}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [result,setResult]=useState<TestResult|null>(null);

  async function runTest(){
    if(!window.confirm('This test sends a fixed, synthetic Bible-study question and answer to Google Gemini. Google may use free-tier prompts and responses to improve its products. No participant submission or personal information is sent. Continue?'))return;
    setBusy(true);
    setError('');
    setResult(null);
    try{
      const response=await fetch('/api/admin/ai-test',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({confirmSyntheticTest:true})
      });
      const payload=await response.json();
      if(!response.ok){
        setError(payload.error||'The AI test failed.');
        return;
      }
      setResult(payload as TestResult);
    }catch{
      setError('Could not reach the Forum. Try again.');
    }finally{
      setBusy(false);
    }
  }

  return <section className="panel" aria-labelledby="ai-test-heading">
    <h2 id="ai-test-heading">Test free AI provider</h2>
    <p>Gemini free tier is used only with a fixed synthetic sample here. Google may use free-tier prompts and responses to improve its products; never use the free-tier test with real participant answers.</p>
    {!available&&<p className="session-notice">To enable this test, add GEMINI_API_KEY and set GEMINI_TEST_ADULTS_ONLY=true only if the Forum is limited to adults (18+), then restart the app. Google Gemini API terms prohibit use in apps directed to or likely accessed by under-18s.</p>}
    {error&&<p className="form-error" role="alert">{error}</p>}
    {result&&<div className="session-notice" role="status"><b>{result.provider} test succeeded ({result.model}).</b><p>Suggested score: {result.suggestion.suggestedMarks} / 1</p><p>{result.suggestion.rationale}</p><p>{result.suggestion.feedback}</p><p>This test does not change any submission or marks.</p></div>}
    <button className="button-outline" type="button" disabled={!available||busy} onClick={runTest}>{busy?'Testing…':'Run synthetic AI test'}</button>
  </section>;
}
