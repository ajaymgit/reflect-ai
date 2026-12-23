import { Router } from "express";
import rateLimit from "express-rate-limit";
import ChatSession from "../../models/ChatSession.js";
import { policyConfig } from "../../shared/config/env.js";
import { requireAuth } from "../../shared/middleware/auth.js";
import { validateRequest } from "../../shared/middleware/validateRequest.js";
import { chatMessageSchema } from "../../shared/validators/chatSchemas.js";
import { asyncHandler } from "../../shared/utils/asyncHandler.js";
import { processChatTurn } from "./service.js";

const router = Router();

const chatLimiter = rateLimit({
  windowMs: policyConfig.chatRateLimit.windowMs,
  max: policyConfig.chatRateLimit.max,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?._id?.toString() || req.ip,
  message: {
    code: "RATE_LIMITED",
    message: "Too many chat requests. Try again shortly.",
  },
});

router.post(
  "/message",
  requireAuth,
  chatLimiter,
  validateRequest(chatMessageSchema),
  asyncHandler(async (req, res) => {
    const result = await processChatTurn({
      userId: req.user._id,
      userMessage: req.validated.body.message,
      chatSettings: req.validated.body.settings || {},
      voiceNote: req.validated.body.voiceNote || null,
    });

    res.json(result);
  }),
);

router.get(
  "/session",
  requireAuth,
  asyncHandler(async (req, res) => {
    const session = await ChatSession.findOne({ userId: req.user._id });
    const flags = session?.flags || [];
    const profileTopics = session?.learnedProfile?.topics || [];
    const activeTopics = Array.from(new Set([...flags, ...profileTopics]));
    const keyObservations = session?.learnedProfile?.keyObservations || [];
    res.json({
      turns: session?.turns || [],
      flags,
      learnedContext: {
        topicsCount: activeTopics.length,
        activeTopics,
        topics: profileTopics,
        keyObservations,
        lastActiveMood: session?.learnedProfile?.lastActiveMood || null,
        turnsCount: session?.turns?.length || 0,
      },
    });
  }),
);

// "New chat" -- clears the visible thread and the memory context/journal
// evidence future turns can draw on (chatSettings.useMemory reads this same
// turns array server-side in service.js), rather than just resetting client
// state and leaving the old thread to reappear on next load.
router.delete(
  "/session",
  requireAuth,
  asyncHandler(async (req, res) => {
    await ChatSession.updateOne({ userId: req.user._id }, { $set: { turns: [] } }, { upsert: true });
    res.json({ ok: true });
  }),
);

export default router;
