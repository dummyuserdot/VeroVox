import type {
  AppSettings,
  GlossaryEntry,
  PhraseItem,
  StorageBackup,
  TranslationSession,
  VoiceOption,
} from '../types';
import { SEED_PHRASES } from '../data/seedPhrases';

const KEYS = {
  settings: 'verovox:settings',
  phrases: 'verovox:phrases',
  sessionsLegacy: 'verovox:sessions',
  glossary: 'verovox:glossary',
  voicesCache: 'verovox:voices_cache',
} as const;

export const FALLBACK_VOICES: VoiceOption[] = [
  { id: 'Zephyr', display_name: 'Zephyr', description: 'Clear, balanced', gender: 'female', accent: 'Neutral' },
  { id: 'Kore', display_name: 'Kore', description: 'Warm, articulate', gender: 'female', accent: 'Neutral' },
  { id: 'Aoede', display_name: 'Aoede', description: 'Natural, expressive', gender: 'female', accent: 'Neutral' },
  { id: 'Puck', display_name: 'Puck', description: 'Crisp, upbeat', gender: 'male', accent: 'Neutral' },
  { id: 'Charon', display_name: 'Charon', description: 'Calm, resonant', gender: 'male', accent: 'Neutral' },
  { id: 'Fenrir', display_name: 'Fenrir', description: 'Deep, steady', gender: 'male', accent: 'Neutral' },
];

function createDeviceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `vv-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `vv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function detectDefaultDeviceName(): string {
  if (typeof navigator === 'undefined') return 'VeroVox Device';
  const ua = navigator.userAgent;
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? 'Android Phone' : 'Android Tablet';
  if (/Windows/i.test(ua)) return 'Windows PC';
  if (/Macintosh/i.test(ua)) return 'Mac';
  if (/Linux/i.test(ua)) return 'Linux PC';
  return 'VeroVox Device';
}

export function detectDeviceKind(): 'desktop' | 'mobile' | 'tablet' {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent;
  if (/iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return 'tablet';
  if (/iPhone|iPod|Android.*Mobile|Mobile/i.test(ua)) return 'mobile';
  return 'desktop';
}

export function createDefaultSettings(): AppSettings {
  return {
    theme: 'dark',
    deviceId: createDeviceId(),
    deviceName: detectDefaultDeviceName(),
    aiMode: 'online',
    autoLanguageDetect: true,
    speakingLanguage: 'en',
    defaultTargetLanguage: 'es',
    voiceMode: 'mirror',
    voiceName: '',
    languageVoices: {},
    speechSpeed: 1,
    speechPitch: 1,
    speakerVolume: 1,
    echoTargetLanguage: false,
    autoSaveSessions: true,
    transcriptDisplay: 'both',
    selectedMicId: '',
    selectedSpeakerId: '',
    selectedCameraId: '',
    videoQuality: 'balanced',
    enableStunFallback: false,
    enableCallTranslation: true,
    muteRawPeerAudioWhenTranslated: false,
    manualServerUrl: '',
  };
}

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function clamp(num: unknown, min: number, max: number, fallback: number): number {
  if (typeof num !== 'number' || !Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id) continue;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

function sanitizeSettings(defaults: AppSettings, raw: Partial<AppSettings>): AppSettings {
  const theme = raw.theme === 'light' || raw.theme === 'dark' ? raw.theme : defaults.theme;
  const aiMode = raw.aiMode === 'local' || raw.aiMode === 'online' ? raw.aiMode : defaults.aiMode;
  const voiceMode =
    raw.voiceMode === 'mirror' ||
    raw.voiceMode === 'male' ||
    raw.voiceMode === 'female' ||
    raw.voiceMode === 'natural' ||
    raw.voiceMode === 'preset'
      ? raw.voiceMode
      : defaults.voiceMode;
  const videoQuality =
    raw.videoQuality === 'low' || raw.videoQuality === 'balanced' || raw.videoQuality === 'hd'
      ? raw.videoQuality
      : defaults.videoQuality;
  const transcriptDisplay =
    raw.transcriptDisplay === 'both' ||
    raw.transcriptDisplay === 'translated' ||
    raw.transcriptDisplay === 'original'
      ? raw.transcriptDisplay
      : defaults.transcriptDisplay;

  return {
    ...defaults,
    ...raw,
    theme,
    aiMode,
    voiceMode,
    videoQuality,
    transcriptDisplay,
    deviceId: typeof raw.deviceId === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(raw.deviceId.trim()) ? raw.deviceId.trim() : defaults.deviceId,
    deviceName: typeof raw.deviceName === 'string' && raw.deviceName.trim() ? raw.deviceName.trim().slice(0, 40) : defaults.deviceName,
    speechSpeed: clamp(raw.speechSpeed, 0.6, 1.6, defaults.speechSpeed),
    speechPitch: clamp(raw.speechPitch, 0.7, 1.4, defaults.speechPitch),
    speakerVolume: clamp(raw.speakerVolume, 0, 1, defaults.speakerVolume),
    languageVoices:
      raw.languageVoices && typeof raw.languageVoices === 'object' && !Array.isArray(raw.languageVoices)
        ? raw.languageVoices
        : {},
  };
}

export function loadSettings(): AppSettings {
  const defaults = createDefaultSettings();
  const stored = safeRead<Partial<AppSettings>>(KEYS.settings, {});
  const merged = sanitizeSettings(defaults, stored && typeof stored === 'object' ? stored : {});
  if (!stored.deviceId || stored.deviceId.length < 8) {
    saveSettings(merged);
  }
  return merged;
}

export function saveSettings(settings: AppSettings): void {
  safeWrite(KEYS.settings, settings);
}

export function loadPhrases(): PhraseItem[] {
  try {
    const raw = localStorage.getItem(KEYS.phrases);
    if (raw === null) {
      safeWrite(KEYS.phrases, SEED_PHRASES);
      return SEED_PHRASES;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return SEED_PHRASES;
    return dedupeById(parsed as PhraseItem[]).filter(
      (p) => typeof p.translatedText === 'string' && typeof p.targetLanguageCode === 'string'
    );
  } catch {
    return SEED_PHRASES;
  }
}

export function savePhrases(phrases: PhraseItem[]): void {
  safeWrite(KEYS.phrases, phrases);
}

export function loadLegacySessions(): TranslationSession[] {
  const parsed = safeRead<unknown>(KEYS.sessionsLegacy, []);
  if (!Array.isArray(parsed)) return [];
  return dedupeById(parsed as TranslationSession[]).filter((s) => Array.isArray(s.entries));
}

export function clearLegacySessions(): void {
  try {
    localStorage.removeItem(KEYS.sessionsLegacy);
  } catch {
    // ignore
  }
}

export function loadGlossary(): GlossaryEntry[] {
  const parsed = safeRead<unknown>(KEYS.glossary, []);
  if (!Array.isArray(parsed)) return [];
  return dedupeById(parsed as GlossaryEntry[]).filter(
    (g) => typeof g.source === 'string' && typeof g.target === 'string'
  );
}

export function saveGlossary(glossary: GlossaryEntry[]): void {
  safeWrite(KEYS.glossary, glossary);
}

export function loadCachedVoices(): VoiceOption[] {
  const cached = safeRead<unknown>(KEYS.voicesCache, []);
  if (!Array.isArray(cached) || cached.length === 0) return FALLBACK_VOICES;
  const valid = cached.filter(
    (v): v is VoiceOption =>
      Boolean(v && typeof v === 'object' && typeof (v as VoiceOption).id === 'string' && typeof (v as VoiceOption).display_name === 'string')
  );
  return valid.length > 0 ? valid : FALLBACK_VOICES;
}

export function saveCachedVoices(voices: VoiceOption[]): void {
  if (voices.length > 0) {
    safeWrite(KEYS.voicesCache, voices);
  }
}

export function getLocalStorageBytes(): number {
  let total = 0;
  try {
    for (const key of Object.values(KEYS)) {
      const value = localStorage.getItem(key);
      if (value) total += (key.length + value.length) * 2;
    }
  } catch {
    return 0;
  }
  return total;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function createBackupPayload(
  settings: AppSettings,
  phrases: PhraseItem[],
  sessions: TranslationSession[],
  glossary: GlossaryEntry[]
): StorageBackup {
  return {
    version: 2,
    exportedAt: Date.now(),
    settings,
    phrases,
    sessions,
    glossary,
  };
}

export function parseBackupPayload(jsonText: string): StorageBackup | null {
  try {
    const parsed = JSON.parse(jsonText) as Partial<StorageBackup>;
    if (!parsed || typeof parsed !== 'object') return null;
    if (!Array.isArray(parsed.phrases) || !Array.isArray(parsed.sessions)) return null;
    const defaults = createDefaultSettings();
    const validPhrases = dedupeById(parsed.phrases as PhraseItem[]).filter(
      (p) => typeof p.translatedText === 'string' && typeof p.targetLanguageCode === 'string'
    );
    const validSessions = dedupeById(parsed.sessions as TranslationSession[])
      .filter((s) => typeof s.title === 'string' && Array.isArray(s.entries))
      .map((s) => ({
        ...s,
        createdAt: typeof s.createdAt === 'number' && Number.isFinite(s.createdAt) ? s.createdAt : Date.now(),
        durationSec: typeof s.durationSec === 'number' && Number.isFinite(s.durationSec) && s.durationSec >= 0 ? s.durationSec : 0,
      }));
    const validGlossary = Array.isArray(parsed.glossary)
      ? dedupeById(parsed.glossary as GlossaryEntry[]).filter(
          (g) => typeof g.source === 'string' && typeof g.target === 'string'
        )
      : [];

    return {
      version: 2,
      exportedAt: typeof parsed.exportedAt === 'number' && Number.isFinite(parsed.exportedAt) ? parsed.exportedAt : Date.now(),
      settings: sanitizeSettings(
        defaults,
        parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {}
      ),
      phrases: validPhrases,
      sessions: validSessions,
      glossary: validGlossary,
    };
  } catch {
    return null;
  }
}

export function clearAllLocalData(): void {
  try {
    for (const key of Object.values(KEYS)) {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors
  }
}
