import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { findUserById } from '../db.js';
import { toPublicUser } from '../models/userModel.js';
// Ephemeral fallback secret for local dev/tests when JWT_SECRET is not explicitly set
const EPHEMERAL_DEV_SECRET = crypto.randomBytes(32).toString('hex');
function getJwtSecret() {
    const configured = process.env.JWT_SECRET?.trim();
    if (configured)
        return configured;
    if (process.env.NODE_ENV === 'production') {
        throw new Error('JWT_SECRET environment variable must be set in production.');
    }
    return EPHEMERAL_DEV_SECRET;
}
export function signAuthToken(user) {
    const payload = {
        sub: user.id,
        email: user.email,
        role: user.role,
    };
    const expiresIn = (process.env.JWT_EXPIRES_IN?.trim() || '7d');
    return jwt.sign(payload, getJwtSecret(), { expiresIn });
}
export function verifyAuthToken(token) {
    return jwt.verify(token, getJwtSecret());
}
function extractToken(req) {
    const header = req.headers.authorization;
    if (header && header.startsWith('Bearer ')) {
        const token = header.slice('Bearer '.length).trim();
        if (token)
            return token;
    }
    // Allow `?token=<jwt>` specifically for direct browser PDF download links
    if (typeof req.query.token === 'string' && req.query.token.trim()) {
        return req.query.token.trim();
    }
    return null;
}
export async function requireAuth(req, res, next) {
    const token = extractToken(req);
    if (!token) {
        res.status(401).json({ error: 'Authentication required. Provide a Bearer token.' });
        return;
    }
    try {
        const payload = verifyAuthToken(token);
        const user = await findUserById(payload.sub);
        if (!user) {
            res.status(401).json({ error: 'User account not found or session revoked.' });
            return;
        }
        req.user = toPublicUser(user);
        next();
    }
    catch {
        res.status(401).json({ error: 'Invalid or expired authentication token.' });
    }
}
//# sourceMappingURL=auth.js.map