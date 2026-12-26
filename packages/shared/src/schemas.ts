import { z } from 'zod';

export const usernameSchema = z
  .string()
  .trim()
  .min(3, 'Username must be at least 3 characters')
  .max(24, 'Username must be at most 24 characters')
  .regex(/^[a-zA-Z0-9_]+$/, 'Only letters, numbers, and underscores allowed')
  .transform((v) => v.toLowerCase());

export const updateProfileSchema = z.object({
  username: usernameSchema.optional(),
  displayName: z.string().trim().min(2).max(50).optional(),
  bio: z.string().trim().max(240).optional(),
  avatarUrl: z.string().url().optional().or(z.literal('')),
  coverImageUrl: z.string().url().optional().or(z.literal('')),
  favouriteTeamCode: z.string().trim().min(2).max(8).optional().nullable(),
  isPrivate: z.boolean().optional(),
});

export const createRoomSchema = z.object({
  name: z.string().trim().min(3, 'Room name must be at least 3 characters').max(50),
  description: z.string().trim().max(280).optional(),
  visibility: z.enum(['PUBLIC', 'PRIVATE']).default('PUBLIC'),
  requiresApproval: z.boolean().default(false),
  favouriteTeamCode: z.string().trim().max(8).optional().nullable(),
});

export const updateRoomSchema = z.object({
  name: z.string().trim().min(3).max(50).optional(),
  description: z.string().trim().max(280).optional().nullable(),
  visibility: z.enum(['PUBLIC', 'PRIVATE']).optional(),
  requiresApproval: z.boolean().optional(),
  isArchived: z.boolean().optional(),
});

export const updateRoomMemberRoleSchema = z.object({
  role: z.enum(['ADMIN', 'MODERATOR', 'MEMBER']),
});

export const devLoginSchema = z.object({
  email: z.string().email(),
  displayName: z.string().trim().min(2).max(50).optional(),
  username: usernameSchema.optional(),
  favouriteTeamCode: z.string().trim().max(8).optional(),
});

export const reportSchema = z.object({
  targetType: z.enum(['USER', 'ROOM', 'POST', 'COMMENT', 'MESSAGE']),
  targetId: z.string().min(1),
  reason: z.string().trim().min(5).max(500),
});

export const paginationQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type CreateRoomInput = z.infer<typeof createRoomSchema>;
export type UpdateRoomInput = z.infer<typeof updateRoomSchema>;
export type DevLoginInput = z.infer<typeof devLoginSchema>;
export type ReportInput = z.infer<typeof reportSchema>;
