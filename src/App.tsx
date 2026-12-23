import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookMarked,
  History,
  LayoutDashboard,
  Mic,
  Moon,
  Phone,
  Settings,
  Sun,
  Wifi,
} from 'lucide-react';
import { getLanguageByCode } from './data/languages';
import { SEED_PHRASES } from './data/seedPhrases';
import { idbClearSessions, idbLoadSessions, idbReplaceSessions } from './lib/idb';
import {
  clearAllLocalData,
  clearLegacySessions,
  createDefaultSettings,
  loadCachedVoices,
  loadGlossary,
  loadLegacySessions,
  loadPhrases,
  loadSettings,
  saveCachedVoices,
  saveGlossary,
  savePhrases,
  saveSettings,
} from './lib/storage';
import { resolveEffectiveVoiceName } from './lib/voices';
import type {
  AppSettings,
  AppTab,
  CallType,
  GlossaryEntry,
  LocalAIStatus,
  PhraseItem,
  StorageBackup,
  TranscriptEntry,
  TranslationSession,
  VoiceOption,
} from './types';
import { useMediaDevices } from './hooks/useMediaDevices';
import { useCallSignaling } from './hooks/useCallSignaling';
import { useWebRTCCall } from './hooks/useWebRTCCall';
import { useLiveTranslator } from './hooks/useLiveTranslator';
import { CallModal } from './components/CallModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineBanner } from './components/OfflineBanner';

const DashboardView = lazy(() => import('./components/DashboardView').then((m) => ({ default: m.DashboardView })));
const DevicesView = lazy(() => import('./components/DevicesView').then((m) => ({ default: m.DevicesView })));
const CallView = lazy(() => import('./components/CallView').then((m) => ({ default: m.CallView })));
const TranslateView = lazy(() => import('./components/TranslateView').then((m) => ({ default: m.TranslateView })));
const PhrasebookView = lazy(() => import('./components/PhrasebookView').then((m) => ({ default: m.PhrasebookView })));
const HistoryView = lazy(() => import('./components/HistoryView').then((m) => ({ default: m.HistoryView })));
const SettingsView = lazy(() => import('./components/SettingsView').then((m) => ({ default: m.SettingsView })));

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: typeof Mic }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'devices', label: 'Devices', icon: Wifi },
  { id: 'calls', label: 'Calls', icon: Phone },
  { id: 'translate', label: 'Translator', icon: Mic },
  { id: 'phrasebook', label: 'Phrasebook', icon: BookMarked },
  { id: 'history', label: 'History', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [phrases, setPhrases] = useState<PhraseItem[]>(() => loadPhrases());
  const [sessions, setSessions] = useState<TranslationSession[]>([]);
  const [sessionsLoaded, setSessionsLoaded] = useState(false);
  const [glossary, setGlossary] = useState<GlossaryEntry[]>(() => loadGlossary());
  const [voices, setVoices] = useState<VoiceOption[]>(() => loadCachedVoices());
  const [localAiStatus, setLocalAiStatus] = useState<LocalAIStatus | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const mediaDevices = useMediaDevices();
  const signalingEventRef = useRef<(msg: Record<string, unknown>) => void>(() => undefined);
  const sendSignalRef = useRef<(payload: Record<string, unknown>) => boolean>(() => false);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  // Load & migrate sessions into IndexedDB (removes 5 MB localStorage ceiling)
  useEffect(() => {
    let active = true;
    (async () => {
      const idbList = await idbLoadSessions();
      const legacy = loadLegacySessions();
      if (legacy.length > 0 && idbList.length === 0) {
        await idbReplaceSessions(legacy);
        clearLegacySessions();
        if (active) setSessions(legacy);
      } else if (active) {
        setSessions(idbList);
      }
      if (active) setSessionsLoaded(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!sessionsLoaded) return;
    void idbReplaceSessions(sessions);
  }, [sessions, sessionsLoaded]);

  // Theme syncing
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', settings.theme === 'dark' ? '#0B0E14' : '#F5F7FA');
    }
  }, [settings.theme]);

  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => savePhrases(phrases), [phrases]);
  useEffect(() => saveGlossary(glossary), [glossary]);

  const fetchLocalAiStatus = useCallback(() => {
    fetch('/api/local-ai/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: LocalAIStatus | null) => {
        if (data) setLocalAiStatus(data);
      })
      .catch(() => undefined);
  }, []);

  // Fetch & cache voices + local AI status
  useEffect(() => {
    fetchLocalAiStatus();
    if (!navigator.onLine) return;
    let active = true;
    fetch('/api/voices')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { voices?: VoiceOption[] } | null) => {
        if (active && data?.voices && data.voices.length > 0) {
          setVoices(data.voices);
          saveCachedVoices(data.voices);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [fetchLocalAiStatus]);

  const signaling = useCallSignaling({
    settings,
    hasAudio: mediaDevices.hasAudioInput,
    hasVideo: mediaDevices.hasVideoInput,
    onEvent: (msg) => signalingEventRef.current(msg),
  });

  useEffect(() => {
    sendSignalRef.current = signaling.send;
  }, [signaling.send]);

  const call = useWebRTCCall({
    selectedMicId: settings.selectedMicId,
    selectedCameraId: settings.selectedCameraId,
    selectedSpeakerId: settings.selectedSpeakerId,
    speakerVolume: settings.speakerVolume,
    videoQuality: settings.videoQuality,
    enableStunFallback: settings.enableStunFallback,
    muteRawPeerAudioWhenTranslated: settings.muteRawPeerAudioWhenTranslated,
    enableCallTranslation: settings.enableCallTranslation,
    sendSignal: signaling.send,
    onNotify: notify,
    onCallEnded: ({ peer, callType, durationSec, status, entries }) => {
      if (settings.autoSaveSessions && (durationSec > 0 || entries.length > 0)) {
        const langCode = peer?.receivingLanguage || settings.defaultTargetLanguage;
        const newSession: TranslationSession = {
          id: `call-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: callType === 'video' ? 'video-call' : 'audio-call',
          title: `${callType === 'video' ? 'Video' : 'Audio'} call with ${peer?.name || 'Peer'}`,
          participants: [settings.deviceName, peer?.name || 'Peer'],
          sourceLanguageCode: settings.speakingLanguage,
          targetLanguageCode: langCode,
          voiceName: settings.voiceName || settings.voiceMode,
          createdAt: Date.now(),
          durationSec,
          status,
          entries,
        };
        setSessions((prev) => [newSession, ...prev]);
      }
    },
  });

  useEffect(() => {
    signalingEventRef.current = (msg) => {
      void call.handleSignalingEvent(msg);
      if (msg.type === 'call:incoming' || msg.type === 'call:accepted') {
        setActiveTab('calls');
      }
    };
  }, [call.handleSignalingEvent]);

  // Keep remote WebRTC audio attached persistently even when user navigates between tabs
  useEffect(() => {
    if (call.remoteAudioElRef.current) {
      call.remoteAudioElRef.current.srcObject = call.remoteStream;
    }
  }, [call.remoteStream, call.remoteAudioElRef]);

  // Bidirectional call translation:
  // Your mic is translated directly into the REMOTE peer's receivingLanguage & preferred voice,
  // and relayed over /ws/signaling to the remote peer's speakers — preventing feedback loops.
  const peerTargetLang = call.peer?.receivingLanguage || settings.defaultTargetLanguage;
  const peerVoiceResolved = useMemo(
    () =>
      resolveEffectiveVoiceName(
        call.peer?.voiceMode || settings.voiceMode,
        call.peer?.voiceName || settings.voiceName,
        peerTargetLang,
        settings.languageVoices,
        voices
      ),
    [call.peer?.voiceMode, call.peer?.voiceName, peerTargetLang, settings.languageVoices, settings.voiceMode, settings.voiceName, voices]
  );

  const callRelay = useMemo(
    () => ({
      speakerName: settings.deviceName,
      onAudioChunk: (base64Pcm24k: string) => {
        if (call.callId) {
          sendSignalRef.current({
            type: 'call:translated-audio',
            callId: call.callId,
            data: base64Pcm24k,
          });
        }
      },
      onTranscriptUpdate: (entry: TranscriptEntry) => {
        call.appendLocalCallTranscript(entry);
        if (call.callId) {
          sendSignalRef.current({
            type: 'call:transcript',
            callId: call.callId,
            entry,
          });
        }
      },
      onInterrupted: () => {
        if (call.callId) {
          sendSignalRef.current({ type: 'call:interrupted', callId: call.callId });
        }
      },
    }),
    [call.appendLocalCallTranscript, call.callId, settings.deviceName]
  );

  const callTranslator = useLiveTranslator({
    targetLanguageCode: peerTargetLang,
    voiceName: peerVoiceResolved.voiceName,
    echoTargetLanguage: false,
    glossary,
    speakerVolume: settings.speakerVolume,
    relay: callRelay,
  });

  const callTranslatorStatus = callTranslator.status;
  const callTranslatorStart = callTranslator.start;
  const callTranslatorStop = callTranslator.stop;
  const activeTranslatorKeyRef = useRef<string | null>(null);
  const desiredTranslatorKey = `${peerTargetLang}|${peerVoiceResolved.voiceName}`;

  // Automatically start/stop outgoing call translator using the shared call MediaStream,
  // and cleanly restart if the remote peer changes their receiving language or voice mid-call.
  useEffect(() => {
    const shouldTranslate =
      call.phase === 'active' &&
      settings.enableCallTranslation &&
      settings.aiMode === 'online' &&
      Boolean(call.localStream) &&
      navigator.onLine;

    if (shouldTranslate) {
      if (callTranslatorStatus === 'idle') {
        activeTranslatorKeyRef.current = desiredTranslatorKey;
        void callTranslatorStart(call.localStream);
      } else if (
        (callTranslatorStatus === 'live' || callTranslatorStatus === 'connecting') &&
        activeTranslatorKeyRef.current &&
        activeTranslatorKeyRef.current !== desiredTranslatorKey
      ) {
        activeTranslatorKeyRef.current = desiredTranslatorKey;
        callTranslatorStop(false);
      }
    } else if (callTranslatorStatus === 'live' || callTranslatorStatus === 'connecting') {
      activeTranslatorKeyRef.current = null;
      callTranslatorStop(false);
    } else if (!shouldTranslate) {
      activeTranslatorKeyRef.current = null;
    }
  }, [
    call.phase,
    call.localStream,
    settings.enableCallTranslation,
    settings.aiMode,
    callTranslatorStatus,
    callTranslatorStart,
    callTranslatorStop,
    desiredTranslatorKey,
  ]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleStartCall = useCallback(
    (deviceId: string, type: CallType) => {
      if (signaling.status !== 'connected') {
        notify('Connect to the LAN signaling server first.');
        return;
      }
      signaling.inviteCall(deviceId, type);
      setActiveTab('calls');
    },
    [notify, signaling]
  );

  const handleEndCall = useCallback(() => {
    activeTranslatorKeyRef.current = null;
    callTranslatorStop(false);
    if (call.callId) signaling.endCall(call.callId);
    call.cleanupCall('completed', true);
  }, [call.callId, call.cleanupCall, callTranslatorStop, signaling]);

  const saveSoloSession = useCallback(
    (
      entries: TranscriptEntry[],
      durationSec: number,
      targetLanguageCode: string,
      voiceName: string
    ) => {
      const lang = getLanguageByCode(targetLanguageCode);
      const firstLine = entries[0]?.sourceText || entries[0]?.translatedText || '';
      const shortSnippet = firstLine.length > 36 ? `${firstLine.slice(0, 36).trim()}…` : firstLine;
      const newSession: TranslationSession = {
        id: `sess-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: 'solo',
        title: shortSnippet || `${lang.name} Session`,
        targetLanguageCode,
        voiceName,
        createdAt: Date.now(),
        durationSec,
        status: 'completed',
        entries,
      };
      setSessions((prev) => [newSession, ...prev]);
    },
    []
  );

  const saveToPhrasebook = useCallback(
    (sourceText: string, translatedText: string, targetLanguageCode: string) => {
      setPhrases((prev) => [
        {
          id: `phr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          sourceText,
          translatedText,
          targetLanguageCode,
          category: 'Custom',
          favorite: false,
          createdAt: Date.now(),
        },
        ...prev,
      ]);
    },
    []
  );

  const handleImportBackup = useCallback((backup: StorageBackup) => {
    setSettings(backup.settings);
    setPhrases(backup.phrases);
    setSessions(backup.sessions);
    setGlossary(backup.glossary);
  }, []);

  const handleClearAllData = useCallback(() => {
    clearAllLocalData();
    void idbClearSessions();
    setSettings(createDefaultSettings());
    setPhrases(SEED_PHRASES);
    setSessions([]);
    setGlossary([]);
  }, []);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Persistent hidden remote peer audio element for WebRTC calls */}
      <audio ref={call.remoteAudioElRef} autoPlay playsInline className="hidden" />

      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:h-16 sm:px-6 lg:gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className="font-display text-lg font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            VeroVox
          </button>

          <nav className="hidden items-center gap-4 lg:flex xl:gap-6" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-[var(--accent)]" />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={() => updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
              aria-label={settings.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {settings.theme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      <main>
        <Suspense
          fallback={
            <div className="mx-auto flex min-h-[50vh] max-w-6xl items-center justify-center px-4 text-sm text-[var(--text-muted)]">
              Loading view...
            </div>
          }
        >
        {activeTab === 'dashboard' && (
          <DashboardView
            settings={settings}
            signalingStatus={signaling.status}
            serverIp={signaling.serverIp}
            networkInfo={signaling.networkInfo}
            otherDevices={signaling.otherDevices}
            sessions={sessions}
            hasAudioInput={mediaDevices.hasAudioInput}
            hasVideoInput={mediaDevices.hasVideoInput}
            localAiStatus={localAiStatus}
            activeCallPeer={call.peer}
            onNavigate={setActiveTab}
            onStartCall={handleStartCall}
            onRefresh={() => {
              signaling.reconnectNow();
              fetchLocalAiStatus();
              void mediaDevices.refresh();
            }}
          />
        )}

        {activeTab === 'devices' && (
          <DevicesView
            settings={settings}
            signalingStatus={signaling.status}
            serverIp={signaling.serverIp}
            networkInfo={signaling.networkInfo}
            otherDevices={signaling.otherDevices}
            inCall={call.phase !== 'idle'}
            onUpdateSettings={updateSettings}
            onStartCall={handleStartCall}
            onReconnect={signaling.reconnectNow}
            onNotify={notify}
          />
        )}

        {activeTab === 'calls' && (
          <CallView
            phase={call.phase}
            callType={call.callType}
            peer={call.peer}
            localStream={call.localStream}
            remoteStream={call.remoteStream}
            micMuted={call.micMuted}
            cameraOff={call.cameraOff}
            isScreenSharing={call.isScreenSharing}
            durationSec={call.durationSec}
            error={call.error}
            stats={call.stats}
            transcript={call.transcript}
            remoteSpeaking={call.remoteSpeaking}
            isRecording={call.isRecording}
            translatorStatus={callTranslator.status}
            translatorError={callTranslator.error}
            settings={settings}
            otherDevices={signaling.otherDevices}
            remoteAudioElRef={call.remoteAudioElRef}
            onToggleMic={call.toggleMic}
            onToggleCamera={call.toggleCamera}
            onSwitchCamera={call.switchCamera}
            onToggleScreenShare={call.toggleScreenShare}
            onToggleRecording={call.toggleRecording}
            onEndCall={handleEndCall}
            onStartCall={handleStartCall}
            onUpdateSettings={updateSettings}
            onToggleCallTranslation={() =>
              updateSettings({ enableCallTranslation: !settings.enableCallTranslation })
            }
            onSaveToPhrasebook={saveToPhrasebook}
            onOpenDevices={() => setActiveTab('devices')}
            onNotify={notify}
          />
        )}

        {activeTab === 'translate' && (
          <TranslateView
            settings={settings}
            glossary={glossary}
            voices={voices}
            localAiStatus={localAiStatus}
            onUpdateSettings={updateSettings}
            onSaveSession={saveSoloSession}
            onSaveToPhrasebook={saveToPhrasebook}
            onOpenPhrasebook={() => setActiveTab('phrasebook')}
            onOpenSettings={() => setActiveTab('settings')}
            onNotify={notify}
          />
        )}

        {activeTab === 'phrasebook' && (
          <PhrasebookView
            phrases={phrases}
            defaultTargetLanguage={settings.defaultTargetLanguage}
            onAddPhrase={(p) =>
              setPhrases((prev) => [
                { ...p, id: `phr-${Date.now()}`, favorite: false, createdAt: Date.now() },
                ...prev,
              ])
            }
            onUpdatePhrase={(id, patch) =>
              setPhrases((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)))
            }
            onDeletePhrase={(id) => setPhrases((prev) => prev.filter((item) => item.id !== id))}
            onNotify={notify}
          />
        )}

        {activeTab === 'history' && (
          <HistoryView
            sessions={sessions}
            onDeleteSession={(id) => setSessions((prev) => prev.filter((s) => s.id !== id))}
            onUpdateSession={(id, patch) =>
              setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)))
            }
            onSaveToPhrasebook={saveToPhrasebook}
            onStartTranslate={() => setActiveTab('translate')}
            onNotify={notify}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            settings={settings}
            phrases={phrases}
            sessions={sessions}
            glossary={glossary}
            voices={voices}
            mediaDevices={mediaDevices}
            localAiStatus={localAiStatus}
            networkInfo={signaling.networkInfo}
            onUpdateSettings={updateSettings}
            onAddGlossary={(source, target) =>
              setGlossary((prev) => [
                { id: `gls-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, source, target },
                ...prev,
              ])
            }
            onDeleteGlossary={(id) => setGlossary((prev) => prev.filter((item) => item.id !== id))}
            onImportBackup={handleImportBackup}
            onClearAllData={handleClearAllData}
            onRefreshLocalAi={fetchLocalAiStatus}
            onNotify={notify}
          />
        )}
        </Suspense>
      </main>

      {/* Mobile & Tablet Horizontal Scrollable Bottom Navigation */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)]/95 backdrop-blur-md lg:hidden pb-safe"
        aria-label="Mobile navigation"
      >
        <div className="flex items-center justify-between overflow-x-auto px-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-[54px] min-w-[64px] flex-1 flex-col items-center justify-center gap-1 px-1.5 text-[10px] font-medium whitespace-nowrap cursor-pointer ${
                  active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Global Incoming / Outgoing Call Overlay */}
      <CallModal
        phase={call.phase}
        callType={call.callType}
        peer={call.peer}
        onAccept={() => {
          if (call.callId) signaling.acceptCall(call.callId);
        }}
        onReject={() => {
          if (call.callId) signaling.rejectCall(call.callId);
          call.cleanupCall('rejected', true);
        }}
        onCancel={() => {
          if (call.callId) signaling.cancelCall(call.callId);
          call.cleanupCall('cancelled', false);
        }}
      />

      <OfflineBanner />

      {toast && (
        <div
          className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-2.5 text-xs font-medium text-[var(--text-primary)] shadow-xl lg:bottom-6"
          role="status"
          aria-live="polite"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
