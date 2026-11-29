import { z } from 'zod';

/** The body of every error response, as Nest writes it. */
export const errorSchema = z.object({
  statusCode: z.number().int(),
  message: z.union([z.string(), z.array(z.string()).max(100)]),
  error: z.string().optional(),
});
