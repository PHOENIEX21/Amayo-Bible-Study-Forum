import {z} from 'zod';

const reviewAnswerSchema=z.object({
  questionId:z.string().uuid(),
  marksAwarded:z.number().min(0).max(1000),
  feedback:z.string().trim().max(5000).optional()
});

export const submissionReviewSchema=z.object({
  answers:z.array(reviewAnswerSchema).min(1).max(10)
}).superRefine((value,context)=>{
  const questionIds=new Set<string>();
  value.answers.forEach((answer,index)=>{
    if(questionIds.has(answer.questionId)){
      context.addIssue({code:'custom',path:['answers',index,'questionId'],message:'Each answer can be reviewed once.'});
    }
    questionIds.add(answer.questionId);
  });
});

export type SubmissionReviewAnswer=z.infer<typeof reviewAnswerSchema>;

export function reviewMatchesQuestions(
  questions:{id:string;maximumMarks:number}[],
  reviews:SubmissionReviewAnswer[]
){
  const reviewsByQuestion=new Map(reviews.map(review=>[review.questionId,review]));
  return questions.length===reviews.length
    && reviewsByQuestion.size===reviews.length
    && questions.every(question=>{
      const review=reviewsByQuestion.get(question.id);
      return review!==undefined&&review.marksAwarded<=question.maximumMarks;
    });
}
