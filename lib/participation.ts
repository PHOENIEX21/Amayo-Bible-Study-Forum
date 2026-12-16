import {z} from 'zod';

const answerSchema=z.object({
  questionId:z.string().uuid(),
  answerText:z.string().trim().min(1).max(100000)
});

export const quizSubmissionSchema=z.object({
  answers:z.array(answerSchema).min(1).max(10)
}).superRefine((value,context)=>{
  const questionIds=new Set<string>();
  value.answers.forEach((answer,index)=>{
    if(questionIds.has(answer.questionId)){
      context.addIssue({code:'custom',path:['answers',index,'questionId'],message:'Each question can be answered once.'});
    }
    questionIds.add(answer.questionId);
  });
});

export type QuizAnswerInput=z.infer<typeof answerSchema>;

export function canSubmitQuiz(role:string){
  return role==='PARTICIPANT'||role==='ADMIN';
}

export function answersMatchQuestions(questionIds:string[],answers:QuizAnswerInput[]){
  const submittedIds=new Set(answers.map(answer=>answer.questionId));
  return questionIds.length===submittedIds.size
    && submittedIds.size===answers.length
    && questionIds.every(id=>submittedIds.has(id));
}

export function formatPublicName(fullName:string){
  const parts=fullName.trim().split(/\s+/).filter(Boolean);
  if(!parts.length)return 'Participant';
  const lastInitial=parts.length>1?` ${parts[parts.length-1][0].toLocaleUpperCase()}.`:'';
  return `${parts[0]}${lastInitial}`;
}
