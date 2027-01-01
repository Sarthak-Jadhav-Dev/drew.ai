import { Router } from 'express';
import { z } from 'zod';
import { findUserById, updateUserAiSettings } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { toPublicAiSettings } from '../models/userModel.js';
import { BYOK_PROVIDERS, decryptApiKey, encryptApiKey, isPresetModel, maskApiKey, testByokConnection, } from '../services/byok.js';
export const byokRouter = Router();
const ProviderIdSchema = z.enum(['openrouter', 'gemini', 'openai']);
const TestBodySchema = z.object({
    provider: ProviderIdSchema,
    model: z.string().trim().min(1, 'Model ID is required.').max(120),
    apiKey: z.string().trim().optional(),
});
const SaveBodySchema = z.object({
    provider: ProviderIdSchema,
    model: z.string().trim().min(1, 'Model ID is required.').max(120),
    apiKey: z.string().trim().min(8, 'API key looks too short.').max(400),
    verifiedCustom: z.boolean().optional(),
});
/**
 * GET /api/byok/providers
 * Public catalog of supported BYOK providers and their primary models.
 */
byokRouter.get('/providers', (_req, res) => {
    res.json({ providers: BYOK_PROVIDERS });
});
/**
 * GET /api/byok/settings
 * Returns the authenticated user's masked server-saved BYOK settings (never returns plaintext key).
 */
byokRouter.get('/settings', requireAuth, async (req, res) => {
    const user = await findUserById(req.user.id);
    res.json({
        settings: toPublicAiSettings(user?.aiSettings),
        has_server_key: Boolean(user?.aiSettings?.encryptedApiKey),
    });
});
/**
 * POST /api/byok/test
 * Test-first verification: pings the provider & model with the supplied key (or saved server key).
 */
byokRouter.post('/test', requireAuth, async (req, res) => {
    const parsed = TestBodySchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid test request.' });
        return;
    }
    let apiKey = parsed.data.apiKey?.trim() || '';
    if (!apiKey) {
        const user = await findUserById(req.user.id);
        if (user?.aiSettings?.encryptedApiKey && user.aiSettings.provider === parsed.data.provider) {
            try {
                apiKey = decryptApiKey(user.aiSettings.encryptedApiKey);
            }
            catch {
                res.status(400).json({ error: 'Saved server key could not be decrypted. Please re-enter it.' });
                return;
            }
        }
    }
    if (!apiKey) {
        res.status(400).json({ error: 'Enter an API key to test this model.' });
        return;
    }
    const result = await testByokConnection({
        provider: parsed.data.provider,
        apiKey,
        model: parsed.data.model,
    });
    if (!result.ok) {
        res.status(400).json(result);
        return;
    }
    res.json(result);
});
/**
 * PUT /api/byok/settings
 * Encrypts (AES-256-GCM) and saves the user's BYOK key to MongoDB.
 * Enforces test-first verification whenever a custom (non-preset) model is entered.
 */
byokRouter.put('/settings', requireAuth, async (req, res) => {
    const parsed = SaveBodySchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid BYOK settings.' });
        return;
    }
    const { provider, model, apiKey } = parsed.data;
    const custom = !isPresetModel(provider, model);
    if (custom) {
        // Test-first enforcement for manually entered custom models
        const check = await testByokConnection({ provider, apiKey, model });
        if (!check.ok) {
            res.status(400).json({
                error: check.error || `Custom model "${model}" failed verification and was not saved.`,
                test_result: check,
            });
            return;
        }
    }
    const aiSettings = {
        provider,
        model,
        isCustomModel: custom,
        encryptedApiKey: encryptApiKey(apiKey),
        keyPreview: maskApiKey(apiKey),
        updated_at: new Date().toISOString(),
    };
    await updateUserAiSettings(req.user.id, aiSettings);
    res.json({
        ok: true,
        settings: toPublicAiSettings(aiSettings),
    });
});
/**
 * DELETE /api/byok/settings
 * Permanently removes the user's server-saved BYOK key from MongoDB.
 */
byokRouter.delete('/settings', requireAuth, async (req, res) => {
    await updateUserAiSettings(req.user.id, null);
    res.json({ ok: true, settings: null });
});
//# sourceMappingURL=byok.js.map