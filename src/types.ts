export type AppTab =
  | 'dashboard'
  | 'devices'
  | 'calls'
  | 'translate'
  | 'phrasebook'
  | 'history'
  | 'settings';

export type ThemeMode = 'dark' | 'light';
export type AIMode = 'online' | 'local';
export type VoiceMode = 'mirror' | 'male' | 'female' | 'natural' | 'preset';
export type TranscriptDisplayMode = 'both' | 'translated' | 'original';
export type VideoQualityPreset = 'low' | 'balanced' | 'hd';
export type CallType = 'audio' | 'video';
export type CallPhase = 'idle' | 'outgoing' | 'incoming' | 'connecting' | 'active' | 'ended';
export type PhraseCategory = 'Essentials' | 'Travel' | 'Dining' | 'Medical' | 'Work' | 'Custom';
export type DeviceKind = 'desktop' | 'mobile' | 'tablet' | 'unknown';

export interface LanguageOption {
  code: string;
  name: string;
  nativeName: string;
  rtl?: boolean;
}

export interface VoiceOption {
  id: string;
  display_name: string;
  description: string;
  gender: string;
  accent?: string;
  language_code?: string;
}

export interface NetworkInterfaceInfo {
  name: string;
  address: string;
  netmask: string;
  family: string;
}

export interface NetworkInfo {
  instanceId: string;
  hostname: string;
  platform: string;
  port: number;
  protocol?: 'http' | 'https';
  tlsEnabled?: boolean;
  primaryIp: string;
  interfaces: NetworkInterfaceInfo[];
  udpDiscovery: 'disabled' | 'active' | 'unavailable';
  multicastAddress: string | null;
  lanServers: Array<{ instanceId: string; hostname: string; ip: string; port: number; lastSeen: number }>;
  deviceCount: number;
}

export interface LocalStageStatus {
  configured: boolean;
  reachable: boolean;
  endpoint: string;
  recommended: string[];
}

export interface LocalAIStatus {
  onlineAiAvailable: boolean;
  onlineProvider: string;
  localAiReady: boolean;
  stages: {
    vad: LocalStageStatus;
    asr: LocalStageStatus;
    translate: LocalStageStatus;
    tts: LocalStageStatus;
  };
}

export interface LanDevice {
  deviceId: string;
  name: string;
  ip: string;
  kind: DeviceKind;
  speakingLanguage: string;
  receivingLanguage: string;
  voiceMode: VoiceMode;
  voiceName: string;
  hasAudio: boolean;
  hasVideo: boolean;
  status: 'online' | 'in-call';
  lastSeen: number;
}

export interface CallStats {
  rttMs: number | null;
  packetLossPct: number | null;
  bitrateKbps: number | null;
  quality: 'good' | 'fair' | 'poor' | 'unknown';
}

export interface TranscriptEntry {
  id: string;
  speaker?: 'local' | 'remote';
  speakerName?: string;
  sourceText: string;
  translatedText: string;
  sourceLanguageCode?: string;
  targetLanguageCode: string;
  timestamp: number;
  isComplete: boolean;
}

export interface TranslationSession {
  id: string;
  kind?: 'solo' | 'audio-call' | 'video-call';
  title: string;
  participants?: string[];
  targetLanguageCode: string;
  sourceLanguageCode?: string;
  voiceName: string;
  createdAt: number;
  durationSec: number;
  status?: 'completed' | 'missed' | 'rejected' | 'cancelled' | 'ended';
  pinned?: boolean;
  entries: TranscriptEntry[];
}

export interface PhraseItem {
  id: string;
  sourceText: string;
  translatedText: string;
  pronunciation?: string;
  targetLanguageCode: string;
  category: PhraseCategory;
  favorite: boolean;
  createdAt: number;
}

export interface GlossaryEntry {
  id: string;
  source: string;
  target: string;
}

export interface AppSettings {
  theme: ThemeMode;
  deviceId: string;
  deviceName: string;
  aiMode: AIMode;
  autoLanguageDetect: boolean;
  speakingLanguage: string;
  defaultTargetLanguage: string;
  voiceMode: VoiceMode;
  voiceName: string; // preset voice ID when voiceMode === 'preset' or resolved override
  languageVoices: Record<string, string>;
  speechSpeed: number;
  speechPitch: number;
  speakerVolume: number;
  echoTargetLanguage: boolean;
  autoSaveSessions: boolean;
  transcriptDisplay: TranscriptDisplayMode;
  selectedMicId: string;
  selectedSpeakerId: string;
  selectedCameraId: string;
  videoQuality: VideoQualityPreset;
  enableStunFallback: boolean;
  enableCallTranslation: boolean;
  muteRawPeerAudioWhenTranslated: boolean;
  manualServerUrl: string;
}

export interface StorageBackup {
  version: 2;
  exportedAt: number;
  settings: AppSettings;
  phrases: PhraseItem[];
  sessions: TranslationSession[];
  glossary: GlossaryEntry[];
}
