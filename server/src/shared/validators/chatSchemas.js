import { z } from "zod";

export const chatMessageSchema = z.object({
  body: z.object({
    message: z.string().min(1).max(5000),
    settings: z
      .object({
        mode: z.enum(["conversational", "reflection", "quick", "deep", "analysis"]).optional(),
        responseStyle: z.number().min(0).max(100).optional(),
        useMemory: z.boolean().optional(),
        persona: z.enum(["gentle", "stoic", "cbt"]).optional(),
      })
      .optional(),
    // Set when this turn was sent as a voice note
    voiceNote: z
      .object({
        id: z.string().min(1),
        durationSec: z.number().min(0),
        mimeType: z.string().min(1).max(100),
      })
      .optional(),
  }),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

const mediaItemSchema = z.object({
  type: z.enum(["image", "video"]),
  url: z.string().min(1),
  name: z.string().max(250).optional(),
  mimeType: z.string().max(100).optional(),
});

export const quickJournalSchema = z.object({
  body: z.object({
    content: z.string().min(1).max(10000),
    mood: z.enum(["happy", "calm", "reflective", "sad", "stressed", "angry"]),
    title: z.string().max(200).optional(),
    tags: z.array(z.string().min(1).max(40)).max(20).optional(),
    isKeepsake: z.boolean().optional(),
    revealAt: z.coerce.date().optional(),
    media: z.array(mediaItemSchema).max(15).optional(),
  }),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

export const updateJournalSchema = z.object({
  body: z
    .object({
      content: z.string().min(1).max(10000).optional(),
      mood: z.enum(["happy", "calm", "reflective", "sad", "stressed", "angry"]).optional(),
      title: z.string().max(200).optional(),
      tags: z.array(z.string().min(1).max(40)).max(20).optional(),
      isKeepsake: z.boolean().optional(),
      media: z.array(mediaItemSchema).max(15).optional(),
    })
    .refine((body) => Object.keys(body).length > 0, {
      message: "Provide at least one field to update.",
    }),
  params: z.object({ id: z.string().min(1) }),
  query: z.object({}).optional(),
});

export const renameTagSchema = z.object({
  body: z.object({
    from: z.string().trim().min(1).max(40),
    to: z.string().trim().max(40).optional().default(""),
  }),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});
