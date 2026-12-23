import {
  Camera,
  Laptop,
  Mic,
  Phone,
  RefreshCw,
  Smartphone,
  Tablet,
  Video,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { getLanguageByCode } from '../data/languages';
import type {
  AppSettings,
  AppTab,
  CallType,
  LanDevice,
  LocalAIStatus,
  NetworkInfo,
  TranslationSession,
} from '../types';
import type { SignalingStatus } from '../hooks/useCallSignaling';

interface DashboardViewProps {
  settings: AppSettings;
  signalingStatus: SignalingStatus;
  serverIp: string;
  networkInfo: NetworkInfo | null;
  otherDevices: LanDevice[];
  sessions: TranslationSession[];
  hasAudioInput: boolean;
  hasVideoInput: boolean;
  localAiStatus: LocalAIStatus | null;
  activeCallPeer: LanDevice | null;
  onNavigate: (tab: AppTab) => void;
  onStartCall: (deviceId: string, type: CallType) => void;
  onRefresh: () => void;
}

function DeviceIcon({ kind }: { kind: LanDevice['kind'] }) {
  if (kind === 'mobile') return <Smartphone className="h-4 w-4" aria-hidden="true" />;
  if (kind === 'tablet') return <Tablet className="h-4 w-4" aria-hidden="true" />;
  return <Laptop className="h-4 w-4" aria-hidden="true" />;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function DashboardView({
  settings,
  signalingStatus,
  serverIp,
  networkInfo,
  otherDevices,
  sessions,
  hasAudioInput,
  hasVideoInput,
  localAiStatus,
  activeCallPeer,
  onNavigate,
  onStartCall,
  onRefresh,
}: DashboardViewProps) {
  const recentCalls = sessions.slice(0, 5);
  const speakingLang = getLanguageByCode(settings.speakingLanguage);
  const receivingLang = getLanguageByCode(settings.defaultTargetLanguage);
  const lanConnected = signalingStatus === 'connected';

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6 md:pb-12 md:pt-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Dashboard
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            LAN presence, device readiness, and live multilingual calling.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => onNavigate('translate')}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
          >
            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
            Live Translator
          </button>
        </div>
      </div>

      {/* Summary Row */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <p className="text-xs text-[var(--text-muted)]">My Device</p>
          <p className="mt-1.5 truncate text-base font-semibold text-[var(--text-primary)]">
            {settings.deviceName}
          </p>
          <p className="mt-1 truncate font-mono-tabular text-xs text-[var(--text-secondary)]">
            ID: {settings.deviceId}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-[var(--text-muted)]">Local Network</p>
            {lanConnected ? (
              <Wifi className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            ) : (
              <WifiOff className="h-4 w-4 text-amber-400" aria-hidden="true" />
            )}
          </div>
          <p className="mt-1.5 font-mono-tabular text-base font-semibold text-[var(--text-primary)]">
            {serverIp || networkInfo?.primaryIp || 'Unavailable'}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {lanConnected ? 'Connected to signaling' : signalingStatus === 'connecting' ? 'Connecting...' : 'Disconnected'}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <p className="text-xs text-[var(--text-muted)]">Discovered Devices</p>
          <p className="mt-1.5 font-mono-tabular text-2xl font-semibold text-[var(--text-primary)]">
            {otherDevices.length}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {activeCallPeer ? `In call with ${activeCallPeer.name}` : 'Ready on this network'}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <p className="text-xs text-[var(--text-muted)]">Hardware & AI</p>
          <div className="mt-2 flex items-center gap-4 text-xs">
            <span className="inline-flex items-center gap-1.5 text-[var(--text-primary)]">
              <Mic className={`h-3.5 w-3.5 ${hasAudioInput ? 'text-[var(--accent)]' : 'text-rose-400'}`} />
              {hasAudioInput ? 'Mic' : 'No mic'}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[var(--text-primary)]">
              <Camera className={`h-3.5 w-3.5 ${hasVideoInput ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}`} />
              {hasVideoInput ? 'Cam' : 'No cam'}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
            {settings.aiMode === 'local'
              ? localAiStatus?.localAiReady
                ? 'Local AI ready'
                : 'Local AI not configured'
              : localAiStatus?.onlineAiAvailable
              ? 'Online AI ready'
              : 'Online AI key unset'}
          </p>
        </div>
      </div>

      {/* Main Split */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Nearby LAN Devices */}
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 lg:col-span-7">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                Available Devices
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Speaking {speakingLang.name} · Hearing {receivingLang.name}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('devices')}
              className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
            >
              Manage all
            </button>
          </div>

          {otherDevices.length === 0 ? (
            <div className="mt-5 rounded-xl border border-dashed border-[var(--border-strong)] px-5 py-10 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                No other devices connected yet
              </p>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
                Open{' '}
                <span className="break-all font-mono-tabular text-[var(--text-primary)]">
                  http://{serverIp || 'your-pc-ip'}:{networkInfo?.port || 3000}
                </span>{' '}
                on another phone, tablet, or laptop on the same Wi-Fi/LAN to start calling.
              </p>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-[var(--border-hairline)]">
              {otherDevices.map((dev) => (
                <div
                  key={dev.deviceId}
                  className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--accent)]">
                      <DeviceIcon kind={dev.kind} />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {dev.name}
                      </p>
                      <p className="truncate text-xs text-[var(--text-muted)] font-mono-tabular">
                        {dev.ip} · {getLanguageByCode(dev.receivingLanguage).name} ·{' '}
                        {dev.status === 'in-call' ? 'In call' : 'Online'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={dev.status === 'in-call' || Boolean(activeCallPeer)}
                      onClick={() => onStartCall(dev.deviceId, 'audio')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer min-h-[38px]"
                    >
                      <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                      Audio
                    </button>
                    <button
                      type="button"
                      disabled={dev.status === 'in-call' || Boolean(activeCallPeer)}
                      onClick={() => onStartCall(dev.deviceId, 'video')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:opacity-40 cursor-pointer min-h-[38px]"
                    >
                      <Video className="h-3.5 w-3.5" aria-hidden="true" />
                      Video
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent Calls & Translations */}
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 lg:col-span-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">Recent Activity</h2>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
            >
              View history
            </button>
          </div>

          {recentCalls.length === 0 ? (
            <div className="mt-5 py-10 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">No recent sessions</p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Completed calls and translations appear here automatically.
              </p>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-[var(--border-hairline)]">
              {recentCalls.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                      {s.title}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      {s.kind === 'video-call'
                        ? 'Video call'
                        : s.kind === 'audio-call'
                        ? 'Audio call'
                        : 'Solo translation'}{' '}
                      · {getLanguageByCode(s.targetLanguageCode).name}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono-tabular text-xs text-[var(--text-secondary)]">
                    {formatDuration(s.durationSec)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
