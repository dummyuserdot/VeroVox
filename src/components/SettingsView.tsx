import { useEffect, useRef, useState } from 'react';
import {
  Download,
  Moon,
  Plus,
  Sun,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { LANGUAGES, getLanguageByCode } from '../data/languages';
import { estimateBytes } from '../lib/idb';
import {
  createBackupPayload,
  formatBytes,
  getLocalStorageBytes,
  parseBackupPayload,
} from '../lib/storage';
import { previewSpeechVoice } from '../lib/voices';
import type {
  AIMode,
  AppSettings,
  GlossaryEntry,
  LocalAIStatus,
  NetworkInfo,
  PhraseItem,
  StorageBackup,
  TranslationSession,
  VideoQualityPreset,
  VoiceMode,
  VoiceOption,
} from '../types';
import type { MediaDeviceLists } from '../hooks/useMediaDevices';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  settings: AppSettings;
  phrases: PhraseItem[];
  sessions: TranslationSession[];
  glossary: GlossaryEntry[];
  voices: VoiceOption[];
  mediaDevices: MediaDeviceLists;
  localAiStatus: LocalAIStatus | null;
  networkInfo: NetworkInfo | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onAddGlossary: (source: string, target: string) => void;
  onDeleteGlossary: (id: string) => void;
  onImportBackup: (backup: StorageBackup) => void;
  onClearAllData: () => void;
  onRefreshLocalAi: () => void;
  onNotify: (msg: string) => void;
}

export function SettingsView({
  settings,
  phrases,
  sessions,
  glossary,
  voices,
  mediaDevices,
  localAiStatus,
  networkInfo,
  onUpdateSettings,
  onAddGlossary,
  onDeleteGlossary,
  onImportBackup,
  onClearAllData,
  onRefreshLocalAi,
  onNotify,
}: SettingsViewProps) {
  const [termSource, setTermSource] = useState('');
  const [termTarget, setTermTarget] = useState('');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const localBytes = getLocalStorageBytes();
  const idbBytes = estimateBytes(sessions);

  useEffect(() => {
    if (!confirmClearOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmClearOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmClearOpen]);

  const handleAddGlossary = (e: React.FormEvent) => {
    e.preventDefault();
    if (!termSource.trim() || !termTarget.trim()) return;
    onAddGlossary(termSource.trim(), termTarget.trim());
    setTermSource('');
    setTermTarget('');
    onNotify('Glossary term added.');
  };

  const handlePreviewVoice = () => {
    const lang = getLanguageByCode(settings.defaultTargetLanguage);
    const sample =
      settings.defaultTargetLanguage === 'ur'
        ? 'السلام علیکم، یہ آواز کا نمونہ ہے۔'
        : settings.defaultTargetLanguage === 'ar'
        ? 'مرحباً، هذا نموذج للصوت.'
        : settings.defaultTargetLanguage === 'fr'
        ? 'Bonjour, ceci est un aperçu vocal.'
        : settings.defaultTargetLanguage === 'es'
        ? 'Hola, esta es una vista previa de la voz.'
        : `Hello, this is a voice preview for ${lang.name}.`;

    const gender =
      settings.voiceMode === 'male' || settings.voiceMode === 'female'
        ? settings.voiceMode
        : undefined;
    const res = previewSpeechVoice(
      sample,
      settings.defaultTargetLanguage,
      settings.speechSpeed,
      settings.speechPitch,
      settings.speakerVolume,
      gender
    );
    if (!res.supported) {
      onNotify('Device voice preview is unavailable in this browser.');
    } else if (res.usedFallback) {
      onNotify(`No offline ${lang.name} voice installed — used default browser voice.`);
    }
  };

  const handleExportBackup = () => {
    const payload = createBackupPayload(settings, phrases, sessions, glossary);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `verovox-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Local backup exported.');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseBackupPayload(text);
      if (!parsed) {
        onNotify('Invalid backup file format.');
        return;
      }
      onImportBackup(parsed);
      onNotify('Backup restored locally.');
    } catch {
      onNotify('Unable to read backup file.');
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pb-24 pt-6 sm:px-6 md:pb-12 md:pt-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          Settings
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Network, audio/video devices, AI processing mode, voices, and local storage.
        </p>
      </div>

      <div className="mt-6 space-y-6">
        {/* AI Processing Mode */}
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                AI Processing Mode
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Choose between server-side Gemini Live translation or local companion AI models.
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1">
              {(['online', 'local'] as AIMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onUpdateSettings({ aiMode: mode })}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize cursor-pointer min-h-[34px] ${
                    settings.aiMode === mode
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {mode === 'online' ? 'Online AI' : 'Local AI'}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 border-t border-[var(--border-hairline)] pt-4 sm:grid-cols-2 text-xs">
            <div className="rounded-xl bg-[var(--bg-elevated)] p-3.5">
              <p className="font-medium text-[var(--text-primary)]">Online AI (Gemini Live)</p>
              <p className="mt-1 text-[var(--text-secondary)]">
                {localAiStatus?.onlineAiAvailable
                  ? 'Configured on server (API key stays server-side).'
                  : 'API key not set in server environment.'}
              </p>
            </div>
            <div className="rounded-xl bg-[var(--bg-elevated)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="font-medium text-[var(--text-primary)]">Local AI Companion</p>
                <button
                  type="button"
                  onClick={onRefreshLocalAi}
                  className="text-[11px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
                >
                  Recheck
                </button>
              </div>
              <p className="mt-1 text-[var(--text-secondary)]">
                {localAiStatus?.localAiReady
                  ? 'All local ASR, translation, and TTS stages reachable.'
                  : 'Not running yet. Configure LOCAL_ASR_URL, LOCAL_TRANSLATE_URL, and LOCAL_TTS_URL to enable offline AI translation.'}
              </p>
            </div>
          </div>
        </section>

        {/* Languages & Voice Management */}
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Languages & AI Voices
            </h2>
            <button
              type="button"
              onClick={handlePreviewVoice}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer min-h-[34px]"
            >
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              Preview Voice
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="settings-speaking-lang" className="block text-xs font-medium text-[var(--text-secondary)]">
                My speaking language
              </label>
              <select
                id="settings-speaking-lang"
                value={settings.speakingLanguage}
                onChange={(e) => onUpdateSettings({ speakingLanguage: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] min-h-[44px]"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name} — {l.nativeName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="settings-target-lang" className="block text-xs font-medium text-[var(--text-secondary)]">
                Preferred receiving / target language
              </label>
              <select
                id="settings-target-lang"
                value={settings.defaultTargetLanguage}
                onChange={(e) => onUpdateSettings({ defaultTargetLanguage: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] min-h-[44px]"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name} — {l.nativeName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="settings-voice-mode" className="block text-xs font-medium text-[var(--text-secondary)]">
                Voice mode
              </label>
              <select
                id="settings-voice-mode"
                value={settings.voiceMode}
                onChange={(e) => onUpdateSettings({ voiceMode: e.target.value as VoiceMode })}
                className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] min-h-[44px]"
              >
                <option value="mirror">Mirror speaker voice</option>
                <option value="female">Female voice</option>
                <option value="male">Male voice</option>
                <option value="natural">Natural voice</option>
                <option value="preset">Specific preset voice</option>
              </select>
            </div>

            <div>
              <label htmlFor="settings-preset-voice" className="block text-xs font-medium text-[var(--text-secondary)]">
                Preset voice ({voices.length} available)
              </label>
              <select
                id="settings-preset-voice"
                value={settings.voiceName}
                onChange={(e) => {
                  const next = e.target.value;
                  onUpdateSettings({
                    voiceName: next,
                    voiceMode: next ? 'preset' : settings.voiceMode === 'preset' ? 'mirror' : settings.voiceMode,
                  });
                }}
                className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] min-h-[44px]"
              >
                <option value="">Automatic / Mirror</option>
                {voices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.display_name} {v.gender ? `(${v.gender})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 border-t border-[var(--border-hairline)] pt-4 sm:grid-cols-3">
            <label className="text-xs text-[var(--text-secondary)]">
              <span className="flex justify-between">
                <span>Speed</span>
                <span className="font-mono-tabular">{settings.speechSpeed.toFixed(1)}x</span>
              </span>
              <input
                type="range"
                min={0.6}
                max={1.6}
                step={0.1}
                value={settings.speechSpeed}
                onChange={(e) => onUpdateSettings({ speechSpeed: Number(e.target.value) })}
                className="mt-2 w-full accent-[var(--accent)]"
              />
            </label>
            <label className="text-xs text-[var(--text-secondary)]">
              <span className="flex justify-between">
                <span>Pitch</span>
                <span className="font-mono-tabular">{settings.speechPitch.toFixed(1)}</span>
              </span>
              <input
                type="range"
                min={0.7}
                max={1.4}
                step={0.1}
                value={settings.speechPitch}
                onChange={(e) => onUpdateSettings({ speechPitch: Number(e.target.value) })}
                className="mt-2 w-full accent-[var(--accent)]"
              />
            </label>
            <label className="text-xs text-[var(--text-secondary)]">
              <span className="flex justify-between">
                <span>Volume</span>
                <span className="font-mono-tabular">{Math.round(settings.speakerVolume * 100)}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.speakerVolume}
                onChange={(e) => onUpdateSettings({ speakerVolume: Number(e.target.value) })}
                className="mt-2 w-full accent-[var(--accent)]"
              />
            </label>
          </div>
        </section>

        {/* Audio, Video & Network */}
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Audio, Video & Network
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="settings-mic" className="block text-xs font-medium text-[var(--text-secondary)]">
                Microphone
              </label>
              <select
                id="settings-mic"
                value={settings.selectedMicId}
                onChange={(e) => onUpdateSettings({ selectedMicId: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] min-h-[44px]"
              >
                <option value="">System default microphone</option>
                {mediaDevices.microphones.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Microphone ${i + 1}`}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="settings-camera" className="block text-xs font-medium text-[var(--text-secondary)]">
                Camera
              </label>
              <select
                id="settings-camera"
                value={settings.selectedCameraId}
                onChange={(e) => onUpdateSettings({ selectedCameraId: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] min-h-[44px]"
              >
                <option value="">System default camera</option>
                {mediaDevices.cameras.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Camera ${i + 1}`}
                  </option>
                ))}
              </select>
            </div>

            {mediaDevices.supportsSinkId && (
              <div>
                <label htmlFor="settings-speaker" className="block text-xs font-medium text-[var(--text-secondary)]">
                  Speaker output
                </label>
                <select
                  id="settings-speaker"
                  value={settings.selectedSpeakerId}
                  onChange={(e) => onUpdateSettings({ selectedSpeakerId: e.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] min-h-[44px]"
                >
                  <option value="">System default speaker</option>
                  {mediaDevices.speakers.map((d, i) => (
                    <option key={d.deviceId || i} value={d.deviceId}>
                      {d.label || `Speaker ${i + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label htmlFor="settings-video-quality" className="block text-xs font-medium text-[var(--text-secondary)]">
                Video quality preset
              </label>
              <select
                id="settings-video-quality"
                value={settings.videoQuality}
                onChange={(e) =>
                  onUpdateSettings({ videoQuality: e.target.value as VideoQualityPreset })
                }
                className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] min-h-[44px]"
              >
                <option value="low">Low (360p · saves bandwidth)</option>
                <option value="balanced">Balanced (720p)</option>
                <option value="hd">HD (1080p)</option>
              </select>
            </div>
          </div>

          <div className="mt-5 space-y-3 border-t border-[var(--border-hairline)] pt-4">
            <label className="flex cursor-pointer items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  Mute raw peer voice during translated calls
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  Hear only the translated AI voice track to prevent overlapping speech.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.muteRawPeerAudioWhenTranslated}
                onChange={(e) =>
                  onUpdateSettings({ muteRawPeerAudioWhenTranslated: e.target.checked })
                }
                className="h-4 w-4 rounded accent-[var(--accent)]"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  Auto-save calls & translation sessions
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  Save transcripts locally in IndexedDB automatically when a session ends.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.autoSaveSessions}
                onChange={(e) => onUpdateSettings({ autoSaveSessions: e.target.checked })}
                className="h-4 w-4 rounded accent-[var(--accent)]"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  Allow public STUN fallback
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  Off by default for strict LAN-only privacy. Enable only if calling across routed
                  subnets.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.enableStunFallback}
                onChange={(e) => onUpdateSettings({ enableStunFallback: e.target.checked })}
                className="h-4 w-4 rounded accent-[var(--accent)]"
              />
            </label>
          </div>

          {networkInfo && (
            <p className="mt-4 font-mono-tabular text-xs text-[var(--text-muted)]">
              Host: {networkInfo.hostname} ({networkInfo.primaryIp}:{networkInfo.port}) · UDP
              discovery: {networkInfo.udpDiscovery}
            </p>
          )}
        </section>

        {/* Custom Glossary */}
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Translation Glossary
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Preferred term translations applied during live translation sessions.
          </p>

          <form onSubmit={handleAddGlossary} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
            <input
              type="text"
              value={termSource}
              onChange={(e) => setTermSource(e.target.value)}
              placeholder="Source term"
              className="flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)] min-h-[44px]"
            />
            <input
              type="text"
              value={termTarget}
              onChange={(e) => setTermTarget(e.target.value)}
              placeholder="Preferred translation"
              className="flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)] min-h-[44px]"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add
            </button>
          </form>

          {glossary.length > 0 && (
            <ul className="mt-4 divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)]">
              {glossary.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0 truncate">
                    <span className="font-medium text-[var(--text-primary)]">{item.source}</span>
                    <span className="mx-2 text-[var(--text-muted)]">→</span>
                    <span className="text-[var(--accent)]">{item.target}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteGlossary(item.id)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-rose-500/10 hover:text-rose-400 cursor-pointer"
                    aria-label="Delete glossary term"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Appearance & PWA */}
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Appearance & App Install
              </h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Switch theme or install VeroVox for standalone offline launch.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1">
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ theme: 'dark' })}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer min-h-[34px] ${
                    settings.theme === 'dark'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                  Dark
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ theme: 'light' })}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer min-h-[34px] ${
                    settings.theme === 'light'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                  Light
                </button>
              </div>
              <PWAInstallButton variant="card" />
            </div>
          </div>
        </section>

        {/* Storage & Backup */}
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Local Storage & Backup
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Preferences and phrasebook use localStorage; call transcripts use IndexedDB.
          </p>

          <div className="mt-5 grid grid-cols-2 gap-4 border-y border-[var(--border-hairline)] py-4 sm:grid-cols-4">
            <div>
              <p className="font-mono-tabular text-lg font-semibold text-[var(--text-primary)]">
                {formatBytes(localBytes)}
              </p>
              <p className="text-xs text-[var(--text-muted)]">localStorage</p>
            </div>
            <div>
              <p className="font-mono-tabular text-lg font-semibold text-[var(--text-primary)]">
                {formatBytes(idbBytes)}
              </p>
              <p className="text-xs text-[var(--text-muted)]">IndexedDB</p>
            </div>
            <div>
              <p className="font-mono-tabular text-lg font-semibold text-[var(--text-primary)]">
                {phrases.length}
              </p>
              <p className="text-xs text-[var(--text-muted)]">Phrases</p>
            </div>
            <div>
              <p className="font-mono-tabular text-lg font-semibold text-[var(--text-primary)]">
                {sessions.length}
              </p>
              <p className="text-xs text-[var(--text-muted)]">Sessions</p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleExportBackup}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer min-h-[44px]"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Export Backup
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={(e) => void handleImportFile(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer min-h-[44px]"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              Import Backup
            </button>
            <button
              type="button"
              onClick={() => setConfirmClearOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-rose-500/30 px-4 py-2.5 text-sm font-medium text-rose-400 hover:bg-rose-500/10 cursor-pointer min-h-[44px]"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Reset Local Data
            </button>
          </div>
        </section>
      </div>

      {confirmClearOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-modal-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-2xl">
            <h3 id="reset-modal-title" className="text-lg font-semibold text-[var(--text-primary)]">
              Reset all local data?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
              This removes all saved calls, transcripts, glossary terms, and custom phrases on this
              device and restores the starter phrasebook.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                className="rounded-xl border border-[var(--border-strong)] px-4 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer min-h-[40px]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearAllData();
                  setConfirmClearOpen(false);
                  onNotify('Local data reset to defaults.');
                }}
                className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500 cursor-pointer min-h-[40px]"
              >
                Reset Data
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
