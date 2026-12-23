import { Router } from 'express';
import { z } from 'zod';
import { verificationStatusSchema } from '@clienthunter/shared';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/error.js';
import { check, logActivity } from '../services/db.js';

export const contactsRouter = Router();
contactsRouter.use(requireAuth);
const idParams = z.object({ id: z.string().uuid() });

contactsRouter.patch('/:id', async (req, res) => {
  const { id } = idParams.parse(req.params);
  const { verification_status } = z.object({ verification_status: verificationStatusSchema }).parse(req.body);
  const { data, error } = await req.db!.from('contacts')
    .update({ verification_status, verified_at: verification_status === 'verified' ? new Date().toISOString() : null })
    .eq('id', id).select().maybeSingle();
  check(error);
  if (!data) throw new AppError(404, 'NOT_FOUND', 'Contact not found');
  await logActivity(req, 'contact', 'contact_verification_changed', id, { verification_status });
  res.json(data);
});

contactsRouter.delete('/:id', async (req, res) => {
  const { id } = idParams.parse(req.params);
  check((await req.db!.from('contacts').delete().eq('id', id)).error);
  await logActivity(req, 'contact', 'contact_deleted', id);
  res.status(204).end();
});
