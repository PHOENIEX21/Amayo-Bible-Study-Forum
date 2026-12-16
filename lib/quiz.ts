import {z} from 'zod';
import {isTimeZone} from './timezone.ts';

const questionSchema=z.object({
  questionText:z.string().trim().min(3).max(5000),
  modelAnswer:z.string().trim().min(1).max(10000),
  markingScheme:z.string().trim().min(1).max(10000),
  maximumMarks:z.number().positive().max(1000),
  markingNotes:z.string().trim().max(5000).optional()
});

export const quizSchema=z.object({
  title:z.string().trim().min(3).max(200),
  quizType:z.enum(['DAILY','WEEKLY','MONTHLY','ANNUAL']),
  instructions:z.string().trim().max(10000).optional(),
  openingAt:z.string().datetime(),
  closingAt:z.string().datetime(),
  resultReleaseAt:z.string().datetime().optional(),
  timezone:z.string().trim().min(1).max(100).refine(isTimeZone,'Choose a valid timezone.').default('Africa/Lagos'),
  questions:z.array(questionSchema).min(1).max(10)
}).superRefine((value,context)=>{
  if(new Date(value.openingAt)>=new Date(value.closingAt)){
    context.addIssue({code:'custom',path:['closingAt'],message:'Closing time must be after opening time.'});
  }
  if(value.resultReleaseAt&&new Date(value.resultReleaseAt)<new Date(value.closingAt)){
    context.addIssue({code:'custom',path:['resultReleaseAt'],message:'Result release cannot precede quiz closing.'});
  }
});

export type QuizInput=z.infer<typeof quizSchema>;
export type QuizQuestion=z.infer<typeof questionSchema>;
