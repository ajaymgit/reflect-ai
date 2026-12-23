import mongoose from "mongoose";
import { encryptField, decryptField } from "../shared/utils/encryption.js";

const evidenceSchema = new mongoose.Schema(
  {
    journalId: { type: mongoose.Schema.Types.ObjectId, ref: "JournalEntry" },
    quote: {
      type: String,
      set: (v) => (v === null || v === undefined ? v : encryptField(v)),
      get: (v) => (v === null || v === undefined ? v : decryptField(v)),
    },
    date: Date,
  },
  { _id: false, toJSON: { getters: true }, toObject: { getters: true } },
);

const chatTurnSchema = new mongoose.Schema(
  {
    userMessage: {
      type: String,
      required: true,
      set: encryptField,
      get: decryptField,
    },
    aiResponse: {
      type: String,
      required: true,
      set: encryptField,
      get: decryptField,
    },
    evidence: [evidenceSchema],
    confidence: { type: Number, default: 0 },
    fallback: { type: Boolean, default: false },
    reasoning: {
      type: String,
      default: "",
      set: (v) => encryptField(v ?? ""),
      get: (v) => decryptField(v) ?? "",
    },
    focus: { type: String, default: "general_reflection" },
    flags: [{ type: String }],
    createdAt: { type: Date, default: Date.now },
    voiceNote: {
      type: new mongoose.Schema(
        {
          id: { type: mongoose.Schema.Types.ObjectId, ref: "VoiceNote" },
          durationSec: Number,
          mimeType: String,
        },
        { _id: false },
      ),
      default: null,
    },
  },
  { _id: false, toJSON: { getters: true }, toObject: { getters: true } },
);

const chatSessionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    turns: [chatTurnSchema],
    flags: [{ type: String }],
    learnedProfile: {
      topics: [{ type: String }],
      keyObservations: [{ type: String }],
      totalTurns: { type: Number, default: 0 },
      lastActiveMood: { type: String, default: null },
    },
  },
  {
    timestamps: true,
    toJSON: { getters: true },
    toObject: { getters: true },
  },
);

chatSessionSchema.index({ userId: 1, updatedAt: -1 });

export default mongoose.model("ChatSession", chatSessionSchema);
