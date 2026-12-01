import { z } from 'zod';

const hostLabel = '[a-z0-9]([a-z0-9-]*[a-z0-9])?';
const hostname = new RegExp(`^${hostLabel}(\\.${hostLabel})*$`);

export const createMonitorSchema = z.object({
  name: z.string().trim().min(1).max(100),
  url: z
    .string()
    .trim()
    .max(2048)
    .pipe(z.url({ protocol: /^https?$/, hostname }))
    .refine((url) => {
      const { username, password } = new URL(url);
      return !username && !password;
    }, 'URL must not contain a username or password'),
  checkEverySeconds: z.number().int().min(30).max(86400).optional(),
  timeoutSeconds: z.number().int().min(1).max(30).optional(),
  active: z.boolean().optional(),
});
export type CreateMonitor = z.infer<typeof createMonitorSchema>;

export const updateMonitorSchema = createMonitorSchema.partial();
export type UpdateMonitor = z.infer<typeof updateMonitorSchema>;
