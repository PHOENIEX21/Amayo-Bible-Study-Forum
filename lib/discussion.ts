import {z} from 'zod';

export const discussionTopicSchema=z.object({
  title:z.string().trim().min(3).max(140),
  body:z.string().trim().min(2).max(5000)
});

export const discussionReplySchema=z.object({
  body:z.string().trim().min(2).max(2000)
});

export const discussionModerationSchema=z.object({
  targetType:z.enum(['topic','reply']),
  status:z.enum(['VISIBLE','HIDDEN'])
});
