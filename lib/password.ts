import {z} from 'zod';

export const passwordSchema=z.string().min(10).max(128)
  .refine(password=>new TextEncoder().encode(password).length<=72);

export const passwordChangeSchema=z.object({
  currentPassword:z.string().min(1).max(128),
  newPassword:passwordSchema
}).refine(data=>data.currentPassword!==data.newPassword,{path:['newPassword']});
