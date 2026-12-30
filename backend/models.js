import mongoose from 'mongoose';
const { Schema, model } = mongoose;
const id = { type: Schema.Types.ObjectId, required: true };
export const User = model('User', new Schema({ googleId: { type: String, unique: true }, email: String, name: String, picture: String, institution: String, course: String, sids: [String] }, { timestamps: true }));
export const Room = model('Room', new Schema({ hostId: id, passcodeHash: String, members: [Schema.Types.ObjectId],
  status: { type: String, enum: ['waiting', 'live', 'ended'], default: 'waiting' }, startedAt: Date, endedAt: Date }, { timestamps: true }));
const consent = new Schema({ roomId: id, userId: id, granted: Boolean, version: String, grantedAt: Date, withdrawnAt: Date });
consent.index({ roomId: 1, userId: 1 }, { unique: true });
export const Consent = model('Consent', consent);
const obs = new Schema({ roomId: id, userId: id, timestamp: Date, faceDetected: Boolean, direction: String, analysisStatus: String, cameraOff: Boolean,
  expression: String, expressionConfidence: Number, gestures: [String] });
obs.index({ roomId: 1, userId: 1, timestamp: 1 }, { unique: true });
// Results, alerts and reports are removed automatically after this many days.
export const RETENTION_DAYS = 90;
const expire = { expireAfterSeconds: RETENTION_DAYS * 86400 };
obs.index({ timestamp: 1 }, expire);
export const Observation = model('AiObservation', obs);
const alert = new Schema({ roomId: id, userId: id, type: { type: String }, timestamp: Date });
alert.index({ roomId: 1, userId: 1, type: 1, timestamp: 1 }, { unique: true });
alert.index({ timestamp: 1 }, expire);
export const Alert = model('Alert', alert);
const report = new Schema({ roomId: id, userId: Schema.Types.ObjectId, data: Object }, { timestamps: true, minimize: false });
report.index({ roomId: 1, userId: 1 }, { unique: true });
report.index({ createdAt: 1 }, expire);
export const Report = model('EngagementReport', report);
export const UserSettings = model('UserSettings', new Schema({ userId: { ...id, unique: true },
  theme: { type: String, enum: ['light', 'dim', 'dark'], default: 'light' },
  videoQuality: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
  aiEnabled: { type: Boolean, default: true } }));
