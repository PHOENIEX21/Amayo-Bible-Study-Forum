export type QuestionImportResult={questions:string[]}|{error:string};

const numberedQuestion=/^(?:(?:question|q)\s*)?\d{1,2}\s*[.):\-]\s*(.*)$/i;

export function parsePastedQuestionList(input:string):QuestionImportResult{
  if(input.length>600000)return {error:'Keep the pasted question list under 600,000 characters.'};
  const lines=input.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  if(!lines.length)return {error:'Paste at least one question first.'};

  const hasNumbering=lines.some(line=>numberedQuestion.test(line));
  let questions:string[];
  if(hasNumbering){
    questions=[];
    let current:string[]=[];
    let started=false;
    for(const line of lines){
      const match=line.match(numberedQuestion);
      if(match){
        if(current.length)questions.push(current.join(' ').trim());
        current=[match[1].trim()];
        started=true;
      }else if(started){
        current.push(line);
      }else{
        return {error:'Start the pasted list with a numbered question, such as “1. Your question”.'};
      }
    }
    if(current.length)questions.push(current.join(' ').trim());
  }else{
    questions=lines;
  }

  if(questions.length>10)return {error:'A quiz can have at most 10 questions. Split this list into two quizzes.'};
  if(!questions.length||questions.some(question=>question.length<3))return {error:'Each question must contain at least 3 characters.'};
  if(questions.some(question=>question.length>100000))return {error:'Each question must be 100,000 characters or fewer.'};
  return {questions};
}
