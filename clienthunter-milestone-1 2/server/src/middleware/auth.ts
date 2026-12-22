import type { RequestHandler } from 'express';
import { authClient, createUserClient } from '../config/supabase.js';
import { AppError } from './error.js';

/** Verifies the Supabase access token and attaches the user and an RLS-scoped DB client. */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return next(new AppError(401, 'UNAUTHENTICATED', 'Missing access token'));

  const { data, error } = await authClient.auth.getUser(token);
  if (error || !data.user) return next(new AppError(401, 'UNAUTHENTICATED', 'Invalid or expired access token'));

  req.user = { id: data.user.id, email: data.user.email };
  req.db = createUserClient(token);
  next();
};
