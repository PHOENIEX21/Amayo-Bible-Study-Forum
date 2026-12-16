import {z} from 'zod';

export const announcementSchema=z.object({
  title:z.string().trim().min(3).max(140),
  body:z.string().trim().min(2).max(5000)
});

export const announcementStatusSchema=z.object({
  status:z.enum(['PUBLISHED','ARCHIVED'])
});
