import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookmarkPlus,
  Check,
  Copy,
  Mic,
  MicOff,
  Save,
  Square,
  Trash2,
  Volume2,
  WifiOff,
} from 'lucide-react';
import { LANGUAGES, getLanguageByCode, isRtlLanguage } from '../data/languages';
import { resolveEffectiveVoiceName } from '../lib/voices';
import type {
  AppSettings,
  GlossaryEntry,
  LocalAIStatus,
  TranscriptDisplayMode,
  TranscriptEntry,
  VoiceMode,
  VoiceOption,
} from '../types';
import { useLiveTranslator } from '../hooks/useLiveTranslator';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { WaveformVisualizer } from './WaveformVisualizer';

interface TranslateViewProps {
  settings: AppSettings;
  glossary: GlossaryEntry[];
  voices: VoiceOption[];
  localAiStatus: LocalAIStatus | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSaveSession: (
    entries: TranscriptEntry[],
    durationSec: number,
    targetLanguageCode: string,
    voiceName: string
  ) => void;
  onSaveToPhrasebook: (sourceText: string, translatedText: string, targetLanguageCode: string) => void;
  onOpenPhrasebook: () => void;
  onOpenSettings: () => void;
  onNotify: (msg: string) => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatClock(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function TranslateView({
  settings,
  glossary,
  voices,
  localAiStatus,
  onUpdateSettings,
  onSaveSession,
  onSaveToPhrasebook,
  onOpenPhrasebook,
  onOpenSettings,
  onNotify,
}: TranslateViewProps) {
  const isOnline = useOnlineStatus();
  const [targetLang, setTargetLang] = useState(settings.defaultTargetLanguage);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedEntryIds, setSavedEntryIds] = useState<Set<string>>(new Set());
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setTargetLang(settings.defaultTargetLanguage);
  }, [settings.defaultTargetLanguage]);

  const resolvedVoice = useMemo(
    () =>
      resolveEffectiveVoiceName(
        settings.voiceMode,
        settings.voiceName,
        targetLang,
        settings.languageVoices,
        voices
      ),
    [settings.voiceMode, settings.voiceName, targetLang, settings.languageVoices, voices]
  );

  const translator = useLiveTranslator({
    targetLanguageCode: targetLang,
    voiceName: resolvedVoice.voiceName,
    echoTargetLanguage: settings.echoTargetLanguage,
    glossary,
    selectedMicId: settings.selectedMicId,
    speakerVolume: settings.speakerVolume,
    onSessionComplete: (entries, durationSec) => {
      if (settings.autoSaveSessions && entries.length > 0) {
        onSaveSession(entries, durationSec, targetLang, resolvedVoice.voiceName);
        onNotify('Session saved locally to History.');
      }
    },
  });

  useEffect(() => {
    if (translator.transcript.length > 0) {
      transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [translator.transcript]);

  const isLive = translator.status === 'live';
  const isConnecting = translator.status === 'connecting';
  const isLocalMode = settings.aiMode === 'local';
  const selectedLanguage = getLanguageByCode(targetLang);

  const handleLanguageChange = (code: string) => {
    setTargetLang(code);
    onUpdateSettings({ defaultTargetLanguage: code });
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      onNotify('Unable to copy text.');
    }
  };

  const handleSaveEntry = (entry: TranscriptEntry) => {
    if (!entry.translatedText.trim()) return;
    onSaveToPhrasebook(entry.sourceText.trim(), entry.translatedText.trim(), entry.targetLanguageCode);
    setSavedEntryIds((prev) => new Set(prev).add(entry.id));
    onNotify('Saved to offline Phrasebook.');
  };

  const handleManualSaveSession = () => {
    const valid = translator.transcript.filter(
      (e) => e.sourceText.trim().length > 0 || e.translatedText.trim().length > 0
    );
    if (valid.length === 0) return;
    onSaveSession(valid, translator.durationSec || 1, targetLang, resolvedVoice.voiceName);
    onNotify('Session saved locally to History.');
  };

  const showOriginal =
    settings.transcriptDisplay === 'both' || settings.transcriptDisplay === 'original';
  const showTranslated =
    settings.transcriptDisplay === 'both' || settings.transcriptDisplay === 'translated';

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6 md:pb-12 md:pt-8">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-7 lg:col-span-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                Live Translator
              </h1>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                Speak naturally for instant voice-to-voice interpretation.
              </p>
            </div>
            {(isLive || isConnecting) && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)] whitespace-nowrap shrink-0">
                <span className="h-2 w-2 rounded-full bg-[var(--accent)] animate-pulse" />
                {isLive ? 'Live' : 'Connecting'}
              </span>
            )}
          </div>

          <div className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="target-lang"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Translate speech into
              </label>
              <select
                id="target-lang"
                value={targetLang}
                disabled={isLive || isConnecting}
                onChange={(e) => handleLanguageChange(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-3 text-sm font-medium text-[var(--text-primary)] outline-none transition-colors focus:border-[var(--accent)] disabled:opacity-60 min-h-[44px]"
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.name} — {lang.nativeName}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                Input language detected automatically · Output: {selectedLanguage.name}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="voice-mode-select"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Voice style
                </label>
                <select
                  id="voice-mode-select"
                  value={settings.voiceMode}
                  disabled={isLive || isConnecting}
                  onChange={(e) => onUpdateSettings({ voiceMode: e.target.value as VoiceMode })}
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2.5 text-sm font-medium text-[var(--text-primary)] outline-none focus:border-[var(--accent)] disabled:opacity-60 min-h-[44px]"
                >
                  <option value="mirror">Mirror speaker</option>
                  <option value="female">Female voice</option>
                  <option value="male">Male voice</option>
                  <option value="natural">Natural voice</option>
                  <option value="preset">Specific preset</option>
                </select>
              </div>

              {settings.voiceMode === 'preset' && (
                <div>
                  <label
                    htmlFor="voice-select"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Preset voice
                  </label>
                  <select
                    id="voice-select"
                    value={settings.voiceName}
                    disabled={isLive || isConnecting}
                    onChange={(e) => onUpdateSettings({ voiceName: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2.5 text-sm font-medium text-[var(--text-primary)] outline-none focus:border-[var(--accent)] disabled:opacity-60 min-h-[44px]"
                  >
                    <option value="">Default</option>
                    {voices.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.display_name} ({v.gender})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {resolvedVoice.usedFallback && (
              <p className="text-xs text-amber-300">
                Selected voice unavailable offline — using {resolvedVoice.label}.
              </p>
            )}

            <label className="flex cursor-pointer items-center justify-between gap-3 pt-1 text-sm text-[var(--text-secondary)]">
              <span>Echo speech already in {selectedLanguage.name}</span>
              <input
                type="checkbox"
                checked={settings.echoTargetLanguage}
                disabled={isLive || isConnecting}
                onChange={(e) => onUpdateSettings({ echoTargetLanguage: e.target.checked })}
                className="h-4 w-4 rounded accent-[var(--accent)]"
              />
            </label>
          </div>

          <div className="mt-6 border-y border-[var(--border-hairline)] py-5">
            <WaveformVisualizer
              inputLevel={translator.inputLevel}
              outputLevel={translator.outputLevel}
              isLive={isLive}
              isConnecting={isConnecting}
              isMuted={translator.isMuted}
            />
            <div className="mt-3 flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>
                {translator.outputLevel > 0.06
                  ? 'Speaking translation'
                  : isLive
                  ? translator.isMuted
                    ? 'Microphone muted'
                    : `Listening${translator.captureMode === 'worklet' ? ' (AudioWorklet)' : ''}`
                  : isConnecting
                  ? 'Opening audio stream'
                  : `Voice: ${resolvedVoice.label}`}
              </span>
              <span className="font-mono-tabular text-[var(--text-secondary)]">
                {formatDuration(translator.durationSec)}
              </span>
            </div>
          </div>

          {isLocalMode && (
            <div className="mt-5 flex flex-col gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-amber-200">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                <p className="text-xs leading-relaxed">
                  {localAiStatus?.localAiReady
                    ? 'Local AI companion service is reachable on your network, but browser live streaming in this tab is currently wired to Online Gemini Live only. Switch to Online AI Mode to use live speech-to-speech translation here, or use the companion API directly.'
                    : 'Local AI Mode is active and no local AI companion service is running yet. To protect your privacy, VeroVox will not send microphone audio to the cloud in Local AI Mode.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="text-xs font-semibold text-amber-300 underline underline-offset-4 hover:text-amber-100 cursor-pointer"
                >
                  Open AI Settings
                </button>
                <button
                  type="button"
                  onClick={onOpenPhrasebook}
                  className="text-xs font-semibold text-amber-300 underline underline-offset-4 hover:text-amber-100 cursor-pointer"
                >
                  Open offline Phrasebook
                </button>
              </div>
            </div>
          )}

          {!isLocalMode && !isOnline && (
            <div className="mt-5 flex flex-col gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-sm text-amber-200">
              <div className="flex items-start gap-2.5">
                <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                <p className="text-xs leading-relaxed">
                  You are offline. Online live translation requires internet access, while your
                  Phrasebook and History stay available offline.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenPhrasebook}
                className="self-start text-xs font-semibold text-amber-300 underline underline-offset-4 hover:text-amber-100 cursor-pointer"
              >
                Open offline Phrasebook
              </button>
            </div>
          )}

          {translator.error && (
            <div
              className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200"
              role="alert"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <div className="flex-1 leading-relaxed">{translator.error}</div>
            </div>
          )}

          <div className="mt-6 flex items-center gap-3">
            {!isLive && !isConnecting ? (
              <button
                type="button"
                onClick={() => void translator.start()}
                disabled={!isOnline || isLocalMode}
                className="flex flex-1 items-center justify-center gap-2.5 rounded-xl bg-[var(--accent)] px-5 py-3.5 text-sm font-semibold text-[var(--accent-contrast)] transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-45 min-h-[48px] cursor-pointer"
              >
                <Mic className="h-4 w-4" aria-hidden="true" />
                {isLocalMode ? 'Local AI Streaming Not Wired' : 'Start Translation'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={translator.toggleMute}
                  disabled={isConnecting}
                  className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)] disabled:opacity-50 cursor-pointer"
                  aria-label={translator.isMuted ? 'Unmute microphone' : 'Mute microphone'}
                >
                  {translator.isMuted ? (
                    <MicOff className="h-4 w-4 text-rose-400" />
                  ) : (
                    <Mic className="h-4 w-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => translator.stop(true)}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-rose-500 min-h-[48px] cursor-pointer"
                >
                  <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  Stop Session
                </button>
              </>
            )}
          </div>

          {glossary.length > 0 && (
            <p className="mt-4 text-xs text-[var(--text-muted)]">
              Active glossary: {glossary.length} custom {glossary.length === 1 ? 'term' : 'terms'} applied.
            </p>
          )}
        </section>

        <section className="flex min-h-[420px] flex-col rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] lg:col-span-7 lg:min-h-[560px]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-4 sm:px-6">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Live Transcript
              </h2>
              <p className="text-xs text-[var(--text-muted)] font-mono-tabular">
                {translator.transcript.length}{' '}
                {translator.transcript.length === 1 ? 'utterance' : 'utterances'} · Stored in IndexedDB
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 rounded-lg bg-[var(--bg-elevated)] p-0.5">
                {(['both', 'translated', 'original'] as TranscriptDisplayMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onUpdateSettings({ transcriptDisplay: mode })}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize cursor-pointer ${
                      settings.transcriptDisplay === mode
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
              {translator.transcript.length > 0 && (
                <>
                  {!settings.autoSaveSessions && (
                    <button
                      type="button"
                      onClick={handleManualSaveSession}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer min-h-[34px]"
                    >
                      <Save className="h-3.5 w-3.5" aria-hidden="true" />
                      Save
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={translator.clearTranscript}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer min-h-[34px]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Clear
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
            {translator.transcript.length === 0 ? (
              <div className="flex h-full min-h-[280px] flex-col items-center justify-center text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-elevated)] text-[var(--text-muted)]">
                  <Volume2 className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="mt-4 text-sm font-medium text-[var(--text-primary)]">
                  No spoken phrases yet
                </p>
                <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[var(--text-secondary)]">
                  Start a live session and begin speaking. Original speech and translated output
                  appear here with automatic RTL formatting for Urdu, Arabic, and Persian.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                {translator.transcript.map((entry) => {
                  const lang = getLanguageByCode(entry.targetLanguageCode);
                  const rtl = isRtlLanguage(entry.targetLanguageCode);
                  const isSaved = savedEntryIds.has(entry.id);
                  const isCopied = copiedId === entry.id;

                  return (
                    <article
                      key={entry.id}
                      className="border-b border-[var(--border-hairline)] pb-5 last:border-b-0 last:pb-0"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                        <span>Original · {lang.name}</span>
                        <span className="font-mono-tabular">{formatClock(entry.timestamp)}</span>
                      </div>

                      {showOriginal && entry.sourceText && (
                        <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                          {entry.sourceText}
                        </p>
                      )}

                      {showTranslated && entry.translatedText && (
                        <p
                          dir={rtl ? 'rtl' : 'ltr'}
                          className="mt-2 text-base font-medium leading-relaxed text-[var(--text-primary)]"
                        >
                          {entry.translatedText}
                        </p>
                      )}

                      {entry.translatedText && (
                        <div className="mt-3 flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => void handleCopy(entry.id, entry.translatedText)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer min-h-[32px]"
                          >
                            {isCopied ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                Copy
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEntry(entry)}
                            disabled={isSaved}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--accent)] disabled:text-[var(--accent)] cursor-pointer min-h-[32px]"
                          >
                            {isSaved ? (
                              <>
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                Saved
                              </>
                            ) : (
                              <>
                                <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                                Save phrase
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
                <div ref={transcriptEndRef} />
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
