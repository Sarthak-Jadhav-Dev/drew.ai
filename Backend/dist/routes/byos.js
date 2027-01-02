import { Router } from 'express';
import { z } from 'zod';
import { findUserById, updateUserStorageSettings } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { toPublicStorageSettings } from '../models/userModel.js';
import { decryptApiKey, encryptApiKey, maskApiKey } from '../services/byok.js';
import { normalizeFolderPrefix, normalizeSupabaseUrl, testSupabaseStorage, } from '../services/byos.js';
export const byosRouter = Router();
const StorageModeSchema = z.enum(['local', 'database', 'supabase']);
const SupabaseTestBodySchema = z.object({
    projectUrl: z.string().trim().url('Enter a valid Supabase Project URL (e.g. https://xxxx.supabase.co).'),
    bucket: z.string().trim().min(1, 'Bucket name is required.').max(120),
    apiKey: z.string().trim().optional(),
    folderPrefix: z.string().trim().max(120).optional(),
    isPublic: z.boolean().optional(),
});
const SaveStorageBodySchema = z.object({
    mode: StorageModeSchema,
    supabase: z
        .object({
        projectUrl: z.string().trim().url('Enter a valid Supabase Project URL.'),
        bucket: z.string().trim().min(1, 'Bucket name is required.').max(120),
        apiKey: z.string().trim().optional(),
        folderPrefix: z.string().trim().max(120).optional(),
        isPublic: z.boolean().optional(),
    })
        .optional(),
});
/**
 * GET /api/byos/settings
 * Returns the user's configured storage mode and masked Supabase config (never plaintext key).
 */
byosRouter.get('/settings', requireAuth, async (req, res) => {
    const user = await findUserById(req.user.id);
    res.json({
        settings: toPublicStorageSettings(user?.storageSettings),
    });
});
/**
 * POST /api/byos/test
 * Test-first verification for Supabase Storage credentials and bucket write permissions.
 */
byosRouter.post('/test', requireAuth, async (req, res) => {
    const parsed = SupabaseTestBodySchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Supabase test request.' });
        return;
    }
    let apiKey = parsed.data.apiKey?.trim() || '';
    if (!apiKey) {
        const user = await findUserById(req.user.id);
        if (user?.storageSettings?.supabase?.encryptedApiKey) {
            try {
                apiKey = decryptApiKey(user.storageSettings.supabase.encryptedApiKey);
            }
            catch {
                res.status(400).json({ error: 'Saved Supabase API key could not be decrypted. Please re-enter it.' });
                return;
            }
        }
    }
    if (!apiKey) {
        res.status(400).json({ error: 'Enter your Supabase Service Role or API key to test.' });
        return;
    }
    const result = await testSupabaseStorage({
        projectUrl: parsed.data.projectUrl,
        bucket: parsed.data.bucket,
        apiKey,
        folderPrefix: parsed.data.folderPrefix,
        isPublic: parsed.data.isPublic,
    });
    if (!result.ok) {
        res.status(400).json(result);
        return;
    }
    res.json(result);
});
/**
 * PUT /api/byos/settings
 * Saves the user's preferred PDF storage backend (`local`, `database`, or `supabase`).
 * Supabase keys are encrypted at rest with AES-256-GCM and verified before saving.
 */
byosRouter.put('/settings', requireAuth, async (req, res) => {
    const parsed = SaveStorageBodySchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid storage settings.' });
        return;
    }
    const { mode, supabase } = parsed.data;
    const user = await findUserById(req.user.id);
    if (mode !== 'supabase') {
        const nextSettings = {
            mode,
            // Preserve previously saved Supabase details so switching back doesn't force re-entry
            supabase: user?.storageSettings?.supabase ?? null,
            updated_at: new Date().toISOString(),
        };
        await updateUserStorageSettings(req.user.id, nextSettings);
        res.json({ ok: true, settings: toPublicStorageSettings(nextSettings) });
        return;
    }
    if (!supabase) {
        res.status(400).json({ error: 'Supabase configuration is required when mode is "supabase".' });
        return;
    }
    let plainKey = supabase.apiKey?.trim() || '';
    if (!plainKey && user?.storageSettings?.supabase?.encryptedApiKey) {
        try {
            plainKey = decryptApiKey(user.storageSettings.supabase.encryptedApiKey);
        }
        catch {
            res.status(400).json({ error: 'Saved Supabase API key could not be decrypted. Please re-enter it.' });
            return;
        }
    }
    if (plainKey.length < 12) {
        res.status(400).json({ error: 'Enter a valid Supabase API / Service Role key.' });
        return;
    }
    // Test-first enforcement before persisting Supabase credentials
    const check = await testSupabaseStorage({
        projectUrl: supabase.projectUrl,
        bucket: supabase.bucket,
        apiKey: plainKey,
        folderPrefix: supabase.folderPrefix,
        isPublic: supabase.isPublic,
    });
    if (!check.ok) {
        res.status(400).json({
            error: check.error || 'Supabase Storage connection test failed and was not saved.',
            test_result: check,
        });
        return;
    }
    const nextSettings = {
        mode: 'supabase',
        supabase: {
            projectUrl: normalizeSupabaseUrl(supabase.projectUrl),
            bucket: supabase.bucket.trim(),
            folderPrefix: normalizeFolderPrefix(supabase.folderPrefix),
            isPublic: Boolean(supabase.isPublic),
            encryptedApiKey: encryptApiKey(plainKey),
            keyPreview: maskApiKey(plainKey),
        },
        updated_at: new Date().toISOString(),
    };
    await updateUserStorageSettings(req.user.id, nextSettings);
    res.json({ ok: true, settings: toPublicStorageSettings(nextSettings) });
});
/**
 * DELETE /api/byos/settings
 * Removes saved Supabase credentials and resets storage mode back to `local`.
 */
byosRouter.delete('/settings', requireAuth, async (req, res) => {
    await updateUserStorageSettings(req.user.id, null);
    res.json({
        ok: true,
        settings: toPublicStorageSettings(null),
    });
});
//# sourceMappingURL=byos.js.map