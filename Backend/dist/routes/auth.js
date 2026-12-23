import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { createUser, findUserByEmail } from '../db.js';
import { requireAuth, signAuthToken, } from '../middleware/auth.js';
import { toPublicUser } from '../models/userModel.js';
export const authRouter = Router();
const RegisterSchema = z.object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80),
    email: z.string().trim().email('Valid email address is required.').toLowerCase(),
    password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
});
const LoginSchema = z.object({
    email: z.string().trim().email('Valid email address is required.').toLowerCase(),
    password: z.string().min(1, 'Password is required.'),
});
/**
 * POST /api/auth/register
 * Creates a new user account in MongoDB (or fallback store) and returns a signed JWT.
 */
authRouter.post('/register', async (req, res) => {
    const parsed = RegisterSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({
            error: parsed.error.issues[0]?.message || 'Invalid registration data.',
            details: parsed.error.issues,
        });
        return;
    }
    try {
        const existing = await findUserByEmail(parsed.data.email);
        if (existing) {
            res.status(409).json({ error: 'An account with this email already exists.' });
            return;
        }
        const passwordHash = await bcrypt.hash(parsed.data.password, 12);
        const now = new Date().toISOString();
        const user = {
            id: `usr_${crypto.randomBytes(6).toString('hex')}`,
            name: parsed.data.name,
            email: parsed.data.email,
            passwordHash,
            role: 'user',
            created_at: now,
            updated_at: now,
        };
        await createUser(user);
        const token = signAuthToken(user);
        res.status(201).json({
            token,
            user: toPublicUser(user),
        });
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : '';
        const isDuplicate = msg === 'DUPLICATE_EMAIL' ||
            (typeof err === 'object' && err !== null && err.code === 11000);
        if (isDuplicate) {
            res.status(409).json({ error: 'An account with this email already exists.' });
            return;
        }
        res.status(500).json({ error: 'Failed to register user.' });
    }
});
/**
 * POST /api/auth/login
 * Verifies credentials against MongoDB and returns a signed JWT.
 */
authRouter.post('/login', async (req, res) => {
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({
            error: parsed.error.issues[0]?.message || 'Invalid login credentials.',
            details: parsed.error.issues,
        });
        return;
    }
    try {
        const user = await findUserByEmail(parsed.data.email);
        if (!user) {
            res.status(401).json({ error: 'Invalid email or password.' });
            return;
        }
        const matches = await bcrypt.compare(parsed.data.password, user.passwordHash);
        if (!matches) {
            res.status(401).json({ error: 'Invalid email or password.' });
            return;
        }
        const token = signAuthToken(user);
        res.json({
            token,
            user: toPublicUser(user),
        });
    }
    catch {
        res.status(500).json({ error: 'Failed to authenticate user.' });
    }
});
/**
 * GET /api/auth/me
 * Returns the currently authenticated user's profile.
 */
authRouter.get('/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
});
/**
 * POST /api/auth/logout
 * Stateless JWT logout acknowledgement (client clears stored token).
 */
authRouter.post('/logout', (_req, res) => {
    res.json({ ok: true, message: 'Logged out successfully.' });
});
//# sourceMappingURL=auth.js.map