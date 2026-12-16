import assert from 'node:assert/strict';
import {quizSchema} from '../lib/quiz.ts';
import {parsePastedQuestionList} from '../lib/quiz-question-import.ts';
import {answersMatchQuestions,canSubmitQuiz,formatPublicName,quizSubmissionSchema} from '../lib/participation.ts';
import {extractGeminiOutputText,extractOpenAIOutputText,parseAiLeaderboardSummary,parseAiMarkingSuggestion} from '../lib/ai-marking.ts';
import {announcementSchema,announcementStatusSchema} from '../lib/announcements.ts';
import {discussionModerationSchema,discussionReplySchema,discussionTopicSchema} from '../lib/discussion.ts';
import {passwordChangeSchema,passwordSchema} from '../lib/password.ts';
import {isCurrentSessionVersion} from '../lib/session-version.ts';
import {reviewMatchesQuestions,submissionReviewSchema} from '../lib/review.ts';
import {forumTimeToIso,isoToForumTime} from '../lib/timezone.ts';

const question={questionText:'Name one book of the Bible.',modelAnswer:'Genesis',markingScheme:'One mark for a valid book name.',maximumMarks:1};
const base={
  title:'Weekly Bible Study',
  quizType:'WEEKLY',
  openingAt:'2026-12-17T09:00:00.000Z',
  closingAt:'2026-12-18T09:00:00.000Z',
  questions:[question]
};

assert.equal(quizSchema.safeParse(base).success,true);
assert.equal(quizSchema.safeParse({...base,questions:[{...question,markingScheme:question.modelAnswer}]}).success,true);
assert.equal(quizSchema.safeParse({...base,questions:Array.from({length:10},()=>question)}).success,true);
assert.equal(quizSchema.safeParse({...base,questions:Array.from({length:11},()=>question)}).success,false);
assert.equal(quizSchema.safeParse({...base,questions:[]}).success,false);
assert.equal(quizSchema.safeParse({...base,closingAt:'2026-12-16T09:00:00.000Z'}).success,false);
assert.equal(quizSchema.safeParse({...base,resultReleaseAt:'2026-12-17T08:00:00.000Z'}).success,false);
assert.equal(quizSchema.safeParse({...base,questions:[{...question,maximumMarks:0}]}).success,false);
assert.equal(quizSchema.safeParse({...base,timezone:'Not/A_Timezone'}).success,false);
assert.equal(quizSchema.safeParse({...base,quizType:'DAILY',questions:[{...question,questionText:''}]}).success,true);
assert.deepEqual(parsePastedQuestionList(Array.from({length:10},(_,index)=>`${index+1}. Question ${index+1}?`).join('\n')),{questions:Array.from({length:10},(_,index)=>`Question ${index+1}?`)});
assert.deepEqual(parsePastedQuestionList('1) Name one book.\nfrom the Old Testament.\n2) Name one Gospel.'),{questions:['Name one book. from the Old Testament.','Name one Gospel.']});
assert.deepEqual(parsePastedQuestionList('Name one book.\nName one Gospel.'),{questions:['Name one book.','Name one Gospel.']});
assert.deepEqual(parsePastedQuestionList(''),{error:'Paste at least one question first.'});
assert.deepEqual(parsePastedQuestionList(Array.from({length:11},(_,index)=>`${index+1}. Question ${index+1}?`).join('\n')),{error:'A quiz can have at most 10 questions. Split this list into two quizzes.'});

const questionIds=['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222'];
const answers=questionIds.map((questionId,index)=>({questionId,answerText:`Answer ${index+1}`}));
assert.equal(quizSubmissionSchema.safeParse({answers}).success,true);
assert.equal(quizSubmissionSchema.safeParse({answers:[{...answers[0],answerText:'x'.repeat(100000)}]}).success,true);
assert.equal(quizSubmissionSchema.safeParse({answers:[{...answers[0],answerText:'x'.repeat(100001)}]}).success,false);
assert.equal(quizSubmissionSchema.safeParse({answers:[...answers,{...answers[0]}]}).success,false);
assert.equal(quizSubmissionSchema.safeParse({answers:[{...answers[0],answerText:'   '},answers[1]]}).success,false);
assert.equal(canSubmitQuiz('PARTICIPANT'),true);
assert.equal(canSubmitQuiz('ADMIN'),true);
assert.equal(canSubmitQuiz('OTHER'),false);
assert.equal(answersMatchQuestions(questionIds,answers),true);
assert.equal(answersMatchQuestions(questionIds,answers.slice(0,1)),false);
assert.equal(answersMatchQuestions(questionIds,[answers[0],{...answers[1],questionId:'33333333-3333-4333-8333-333333333333'}]),false);
const answerLimits=questionIds.map((id,index)=>({id,maximumMarks:index===0?2:5}));
const reviews=questionIds.map((questionId,index)=>({questionId,marksAwarded:index===0?2:3,feedback:'Good answer.'}));
assert.equal(submissionReviewSchema.safeParse({answers:reviews}).success,true);
assert.equal(submissionReviewSchema.safeParse({answers:[...reviews,{...reviews[0]}]}).success,false);
assert.equal(submissionReviewSchema.safeParse({answers:[{...reviews[0],marksAwarded:-1},reviews[1]]}).success,false);
assert.equal(reviewMatchesQuestions(answerLimits,reviews),true);
assert.equal(reviewMatchesQuestions(answerLimits,[{...reviews[0],marksAwarded:2.01},reviews[1]]),false);
assert.equal(reviewMatchesQuestions(answerLimits,reviews.slice(0,1)),false);
const aiSuggestion='{"suggestedMarks":1,"rationale":"The answer matches the model answer.","feedback":"Correct."}';
assert.equal(extractOpenAIOutputText({output:[{content:[{type:'output_text',text:aiSuggestion}]}]}),aiSuggestion);
assert.equal(extractGeminiOutputText({candidates:[{content:{parts:[{text:aiSuggestion}]}}]}),aiSuggestion);
assert.equal(parseAiMarkingSuggestion(aiSuggestion,1)?.suggestedMarks,1);
assert.equal(parseAiMarkingSuggestion(aiSuggestion,0.5),null);
assert.equal(parseAiMarkingSuggestion('not json',1),null);
const expectedTopThree=[{entryLabel:'Entry 1',place:1},{entryLabel:'Entry 2',place:2},{entryLabel:'Entry 3',place:3}];
const topThreeJson=JSON.stringify({
  summary:'The first entry earned the highest score.',
  explanations:expectedTopThree.map(entry=>({...entry,explanation:`${entry.entryLabel} earned ${entry.place}${entry.place===1?'st':entry.place===2?'nd':'rd'} place.`}))
});
assert.equal(parseAiLeaderboardSummary(topThreeJson,expectedTopThree)?.explanations.length,3);
assert.equal(parseAiLeaderboardSummary(topThreeJson,[...expectedTopThree,{entryLabel:'Entry 4',place:4}]),null);
assert.equal(parseAiLeaderboardSummary(topThreeJson.replace('"place":2','"place":1'),expectedTopThree),null);
const tiedTopThree=topThreeJson.replace('"place":2','"place":1');
assert.equal(parseAiLeaderboardSummary(tiedTopThree,[{entryLabel:'Entry 1',place:1},{entryLabel:'Entry 2',place:1},{entryLabel:'Entry 3',place:3}])?.explanations.length,3);
assert.equal(formatPublicName('Amayo Chinedu Paul'),'Amayo P.');
assert.equal(formatPublicName('Single'),'Single');
assert.equal(discussionTopicSchema.safeParse({title:'Weekly study',body:'What did you learn?'}).success,true);
assert.equal(discussionTopicSchema.safeParse({title:'  ',body:'Question'}).success,false);
assert.equal(discussionTopicSchema.safeParse({title:'Study topic',body:'x'.repeat(5001)}).success,false);
assert.equal(discussionReplySchema.safeParse({body:'Thank you for sharing.'}).success,true);
assert.equal(discussionReplySchema.safeParse({body:'x'.repeat(2001)}).success,false);
assert.equal(discussionModerationSchema.safeParse({targetType:'reply',status:'HIDDEN'}).success,true);
assert.equal(discussionModerationSchema.safeParse({targetType:'comment',status:'HIDDEN'}).success,false);
assert.equal(passwordSchema.safeParse('secure-pass-123').success,true);
assert.equal(passwordSchema.safeParse('short').success,false);
assert.equal(passwordSchema.safeParse('😀'.repeat(19)).success,false);
assert.equal(passwordChangeSchema.safeParse({currentPassword:'old-password',newPassword:'new-password-123'}).success,true);
assert.equal(passwordChangeSchema.safeParse({currentPassword:'same-password',newPassword:'same-password'}).success,false);
assert.equal(isCurrentSessionVersion(undefined,0),true);
assert.equal(isCurrentSessionVersion(2,2),true);
assert.equal(isCurrentSessionVersion(1,2),false);
assert.equal(announcementSchema.safeParse({title:'Weekly update',body:'The next meeting is Sunday.'}).success,true);
assert.equal(announcementSchema.safeParse({title:'Hi',body:'Short title'}).success,false);
assert.equal(announcementSchema.safeParse({title:'Forum update',body:'x'.repeat(5001)}).success,false);
assert.equal(announcementStatusSchema.safeParse({status:'ARCHIVED'}).success,true);
assert.equal(announcementStatusSchema.safeParse({status:'DELETED'}).success,false);

assert.equal(forumTimeToIso('2026-12-17T09:00','Africa/Lagos'),'2026-12-17T08:00:00.000Z');
assert.equal(isoToForumTime('2026-12-17T08:00:00.000Z','Africa/Lagos'),'2026-12-17T09:00');
assert.throws(()=>forumTimeToIso('2026-03-08T02:30','America/New_York'));

console.log('Amayo quiz validation tests passed.');
