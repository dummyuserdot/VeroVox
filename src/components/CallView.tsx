import { useEffect, useRef } from 'react';
import {
  BookmarkPlus,
  Camera,
  CameraOff,
  Circle,
  Maximize2,
  Mic,
  MicOff,
  MonitorUp,
  Phone,
  PhoneOff,
  PictureInPicture2,
  SwitchCamera,
  Video,
  Volume2,
} from 'lucide-react';
import { LANGUAGES, getLanguageByCode, isRtlLanguage } from '../data/languages';
import type {
  AppSettings,
  CallPhase,
  CallStats,
  CallType,
  LanDevice,
  TranscriptDisplayMode,
  TranscriptEntry,
  VoiceMode,
} from '../types';
import type { TranslatorStatus } from '../hooks/useLiveTranslator';

interface CallViewProps {
  phase: CallPhase;
  callType: CallType;
  peer: LanDevice | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  micMuted: boolean;
  cameraOff: boolean;
  isScreenSharing: boolean;
  durationSec: number;
  error: string | null;
  stats: CallStats;
  transcript: TranscriptEntry[];
  remoteSpeaking: boolean;
  isRecording: boolean;
  translatorStatus: TranslatorStatus;
  translatorError: string | null;
  settings: AppSettings;
  otherDevices: LanDevice[];
  remoteAudioElRef: React.RefObject<HTMLAudioElement | null>;
  onToggleMic: () => void;
  onToggleCamera: () => void;
  onSwitchCamera: () => void;
  onToggleScreenShare: () => void;
  onToggleRecording: () => void;
  onEndCall: () => void;
  onStartCall: (deviceId: string, type: CallType) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onToggleCallTranslation: () => void;
  onSaveToPhrasebook: (sourceText: string, translatedText: string, targetLanguageCode: string) => void;
  onOpenDevices: () => void;
  onNotify: (msg: string) => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function CallView({
  phase,
  callType,
  peer,
  localStream,
  remoteStream,
  micMuted,
  cameraOff,
  isScreenSharing,
  durationSec,
  error,
  stats,
  transcript,
  remoteSpeaking,
  isRecording,
  translatorStatus,
  translatorError,
  settings,
  otherDevices,
  remoteAudioElRef,
  onToggleMic,
  onToggleCamera,
  onSwitchCamera,
  onToggleScreenShare,
  onToggleRecording,
  onEndCall,
  onStartCall,
  onUpdateSettings,
  onToggleCallTranslation,
  onSaveToPhrasebook,
  onOpenDevices,
  onNotify,
}: CallViewProps) {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (localVideoRef.current && localVideoRef.current.srcObject !== localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, cameraOff, callType, phase]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteVideoRef.current.srcObject !== remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream, callType, phase]);
  void remoteAudioElRef;

  const handlePip = async () => {
    const vid = remoteVideoRef.current;
    if (!vid || !document.pictureInPictureEnabled) {
      onNotify('Picture-in-picture is unavailable on this browser.');
      return;
    }
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await vid.requestPictureInPicture();
    } catch {
      onNotify('Could not enter Picture-in-Picture.');
    }
  };

  const handleFullscreen = async () => {
    if (!stageRef.current) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await stageRef.current.requestFullscreen();
    } catch {
      onNotify('Fullscreen is unavailable on this browser.');
    }
  };

  if (phase === 'idle') {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 pb-24 pt-6 sm:px-6 md:pb-12 md:pt-8">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          Audio & Video Calls
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Peer-to-peer LAN calling with automatic bidirectional voice translation.
        </p>

        {otherDevices.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-16 text-center">
            <Video className="mx-auto h-7 w-7 text-[var(--text-muted)]" aria-hidden="true" />
            <p className="mt-4 text-sm font-medium text-[var(--text-primary)]">
              No active calls right now
            </p>
            <p className="mx-auto mt-1.5 max-w-sm text-xs leading-relaxed text-[var(--text-secondary)]">
              Connect another device on the same Wi-Fi/LAN to start an audio or video call with live
              translation.
            </p>
            <button
              type="button"
              onClick={onOpenDevices}
              className="mt-6 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] cursor-pointer min-h-[44px]"
            >
              Open LAN Devices
            </button>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {otherDevices.map((dev) => (
              <div
                key={dev.deviceId}
                className="flex items-center justify-between gap-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5"
              >
                <div className="min-w-0">
                  <p className="truncate text-base font-semibold text-[var(--text-primary)]">
                    {dev.name}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    {getLanguageByCode(dev.receivingLanguage).name} ·{' '}
                    {dev.status === 'in-call' ? 'In call' : 'Available'}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={dev.status === 'in-call'}
                    onClick={() => onStartCall(dev.deviceId, 'audio')}
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer"
                    aria-label={`Audio call ${dev.name}`}
                  >
                    <Phone className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={dev.status === 'in-call'}
                    onClick={() => onStartCall(dev.deviceId, 'video')}
                    className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:opacity-40 cursor-pointer"
                    aria-label={`Video call ${dev.name}`}
                  >
                    <Video className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  const peerLang = getLanguageByCode(peer?.receivingLanguage || 'en');
  const myLang = getLanguageByCode(settings.defaultTargetLanguage);
  const initials = (peer?.name || 'P').slice(0, 2).toUpperCase();

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-4 sm:px-6 md:pb-10 md:pt-6">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Video / Audio Stage */}
        <div
          ref={stageRef}
          className="relative flex flex-col overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[#090C12] lg:col-span-8"
        >
          {/* Top Overlay */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3 text-xs text-slate-200">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="truncate font-semibold text-white">{peer?.name || 'Peer'}</span>
              <span className="text-slate-400">
                {phase === 'active'
                  ? 'Connected'
                  : phase === 'connecting'
                  ? 'Connecting...'
                  : 'Calling...'}
              </span>
              {remoteSpeaking && (
                <span className="inline-flex items-center gap-1 text-[var(--accent)]">
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Speaking
                </span>
              )}
            </div>
            <div className="flex items-center gap-3 font-mono-tabular text-slate-300">
              {stats.rttMs !== null && <span>{stats.rttMs} ms</span>}
              {stats.quality !== 'unknown' && (
                <span
                  className={
                    stats.quality === 'good'
                      ? 'text-emerald-400'
                      : stats.quality === 'fair'
                      ? 'text-amber-400'
                      : 'text-rose-400'
                  }
                >
                  {stats.quality}
                </span>
              )}
              <span>{formatDuration(durationSec)}</span>
            </div>
          </div>

          {/* Media Surface */}
          <div className="relative flex min-h-[340px] flex-1 items-center justify-center sm:min-h-[420px]">
            {callType === 'video' && remoteStream?.getVideoTracks().length ? (
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className="h-full max-h-[520px] w-full object-cover"
              />
            ) : (
              <div className="flex flex-col items-center justify-center p-8 text-center">
                <div className="flex h-24 w-24 items-center justify-center rounded-full border border-white/10 bg-[#151B27] font-display text-2xl font-semibold text-white">
                  {initials}
                </div>
                <p className="mt-4 text-base font-semibold text-white">{peer?.name || 'Participant'}</p>
                <p className="mt-1 text-xs text-slate-400">
                  Speaks {getLanguageByCode(peer?.speakingLanguage || 'en').name} · Hears{' '}
                  {peerLang.name}
                </p>
              </div>
            )}

            {/* Local Preview PiP */}
            {callType === 'video' && localStream && !cameraOff && (
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className="absolute bottom-3 right-3 h-28 w-20 rounded-xl border border-white/15 bg-black object-cover shadow-xl sm:h-32 sm:w-44"
              />
            )}

            {/* Error Banner */}
            {(error || translatorError) && (
              <div className="absolute left-3 right-3 top-3 rounded-xl border border-rose-500/40 bg-rose-950/90 px-3.5 py-2 text-xs text-rose-100">
                {error || translatorError}
              </div>
            )}
          </div>

          {/* Controls Bar */}
          <div className="flex flex-wrap items-center justify-center gap-2 border-t border-white/10 bg-[#0D111A] p-3 sm:gap-2.5 sm:p-4">
            <button
              type="button"
              onClick={onToggleMic}
              className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                micMuted ? 'bg-rose-600 text-white' : 'bg-white/10 text-white hover:bg-white/15'
              }`}
              aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
            >
              {micMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>

            {callType === 'video' && (
              <>
                <button
                  type="button"
                  onClick={onToggleCamera}
                  className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                    cameraOff ? 'bg-rose-600 text-white' : 'bg-white/10 text-white hover:bg-white/15'
                  }`}
                  aria-label={cameraOff ? 'Turn camera on' : 'Turn camera off'}
                >
                  {cameraOff ? <CameraOff className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => void onSwitchCamera()}
                  className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/15 cursor-pointer"
                  aria-label="Switch camera"
                >
                  <SwitchCamera className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void onToggleScreenShare()}
                  className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                    isScreenSharing
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                      : 'bg-white/10 text-white hover:bg-white/15'
                  }`}
                  aria-label="Share screen"
                >
                  <MonitorUp className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void handlePip()}
                  className="hidden h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/15 sm:flex cursor-pointer"
                  aria-label="Picture in Picture"
                >
                  <PictureInPicture2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleFullscreen()}
                  className="hidden h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/15 sm:flex cursor-pointer"
                  aria-label="Fullscreen"
                >
                  <Maximize2 className="h-4 w-4" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onToggleRecording}
              className={`flex h-11 items-center gap-1.5 rounded-xl px-3 text-xs font-medium cursor-pointer ${
                isRecording
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                  : 'bg-white/10 text-slate-200 hover:bg-white/15'
              }`}
              title="Optional local recording (saves download only)"
            >
              <Circle className={`h-3 w-3 ${isRecording ? 'fill-rose-400 text-rose-400' : ''}`} />
              {isRecording ? 'Recording' : 'Record'}
            </button>

            <button
              type="button"
              onClick={onEndCall}
              className="flex h-11 items-center gap-2 rounded-xl bg-rose-600 px-5 text-xs font-semibold text-white hover:bg-rose-500 cursor-pointer"
            >
              <PhoneOff className="h-4 w-4" aria-hidden="true" />
              End
            </button>
          </div>
        </div>

        {/* Side Panel: Live Call Translation & Transcript */}
        <aside className="flex flex-col rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] lg:col-span-4 lg:max-h-[580px]">
          <div className="space-y-3 border-b border-[var(--border-hairline)] p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Live Call Translation
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  {translatorStatus === 'live'
                    ? `Translating you → ${peerLang.name}`
                    : translatorStatus === 'connecting'
                    ? 'Starting translator...'
                    : 'Paused'}
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleCallTranslation}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer min-h-[34px] ${
                  settings.enableCallTranslation
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                    : 'border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                }`}
              >
                {settings.enableCallTranslation ? 'On' : 'Off'}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="min-w-0 text-xs text-[var(--text-muted)]">
                I want to hear
                <select
                  aria-label="Language I want to hear"
                  value={settings.defaultTargetLanguage}
                  onChange={(e) => onUpdateSettings({ defaultTargetLanguage: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)] min-h-[38px]"
                >
                  {LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="min-w-0 text-xs text-[var(--text-muted)]">
                AI Voice
                <select
                  aria-label="AI voice style"
                  value={settings.voiceMode}
                  onChange={(e) => onUpdateSettings({ voiceMode: e.target.value as VoiceMode })}
                  className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)] min-h-[38px]"
                >
                  <option value="mirror">Mirror speaker</option>
                  <option value="female">Female voice</option>
                  <option value="male">Male voice</option>
                  <option value="natural">Natural voice</option>
                  <option value="preset">Specific preset</option>
                </select>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 rounded-lg bg-[var(--bg-elevated)] p-0.5">
                {(['both', 'translated', 'original'] as TranscriptDisplayMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onUpdateSettings({ transcriptDisplay: m })}
                    className={`rounded-md px-2 py-1 text-[11px] font-medium capitalize cursor-pointer min-h-[30px] ${
                      settings.transcriptDisplay === m
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                <span>Vol</span>
                <input
                  type="range"
                  aria-label="Speaker volume"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.speakerVolume}
                  onChange={(e) => onUpdateSettings({ speakerVolume: Number(e.target.value) })}
                  className="w-16 accent-[var(--accent)]"
                />
              </label>
            </div>
          </div>

          <div className="flex-1 space-y-3.5 overflow-y-auto p-4">
            {transcript.length === 0 ? (
              <p className="py-10 text-center text-xs leading-relaxed text-[var(--text-muted)]">
                You hear {myLang.name}. {peer?.name || 'Peer'} hears {peerLang.name}. Speak clearly
                to see live transcripts here.
              </p>
            ) : (
              transcript.map((entry) => {
                const rtlTarget = isRtlLanguage(entry.targetLanguageCode);
                const showOrig =
                  settings.transcriptDisplay === 'both' || settings.transcriptDisplay === 'original';
                const showTrans =
                  settings.transcriptDisplay === 'both' || settings.transcriptDisplay === 'translated';
                return (
                  <div
                    key={entry.id}
                    className="border-b border-[var(--border-hairline)] pb-3 last:border-b-0 last:pb-0"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                      <span>{entry.speaker === 'local' ? 'You' : peer?.name || 'Peer'}</span>
                      <button
                        type="button"
                        onClick={() => {
                          if (entry.translatedText) {
                            onSaveToPhrasebook(
                              entry.sourceText,
                              entry.translatedText,
                              entry.targetLanguageCode
                            );
                            onNotify('Saved to offline Phrasebook.');
                          }
                        }}
                        className="inline-flex items-center gap-1 hover:text-[var(--accent)] cursor-pointer"
                        aria-label="Save phrase"
                      >
                        <BookmarkPlus className="h-3 w-3" />
                      </button>
                    </div>
                    {showOrig && entry.sourceText && (
                      <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {entry.sourceText}
                      </p>
                    )}
                    {showTrans && entry.translatedText && (
                      <p
                        dir={rtlTarget ? 'rtl' : 'ltr'}
                        className="mt-1 text-sm font-medium leading-relaxed text-[var(--text-primary)]"
                      >
                        {entry.translatedText}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
