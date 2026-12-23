import { useEffect, useState } from 'react';
import {
  Check,
  Edit3,
  Laptop,
  Phone,
  RefreshCw,
  Smartphone,
  Tablet,
  Video,
  Wifi,
} from 'lucide-react';
import { getLanguageByCode } from '../data/languages';
import type { AppSettings, CallType, LanDevice, NetworkInfo } from '../types';
import type { SignalingStatus } from '../hooks/useCallSignaling';

interface DevicesViewProps {
  settings: AppSettings;
  signalingStatus: SignalingStatus;
  serverIp: string;
  networkInfo: NetworkInfo | null;
  otherDevices: LanDevice[];
  inCall: boolean;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onStartCall: (deviceId: string, type: CallType) => void;
  onReconnect: (overrideServerUrl?: string) => void;
  onNotify: (msg: string) => void;
}

function DeviceKindIcon({ kind }: { kind: LanDevice['kind'] }) {
  if (kind === 'mobile') return <Smartphone className="h-5 w-5" aria-hidden="true" />;
  if (kind === 'tablet') return <Tablet className="h-5 w-5" aria-hidden="true" />;
  return <Laptop className="h-5 w-5" aria-hidden="true" />;
}

export function DevicesView({
  settings,
  signalingStatus,
  serverIp,
  networkInfo,
  otherDevices,
  inCall,
  onUpdateSettings,
  onStartCall,
  onReconnect,
  onNotify,
}: DevicesViewProps) {
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(settings.deviceName);
  const [manualHost, setManualHost] = useState(settings.manualServerUrl);

  useEffect(() => {
    if (!editingName) setNameDraft(settings.deviceName);
  }, [settings.deviceName, editingName]);

  useEffect(() => {
    setManualHost(settings.manualServerUrl);
  }, [settings.manualServerUrl]);

  const saveName = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameDraft.trim().slice(0, 40);
    if (!trimmed) return;
    onUpdateSettings({ deviceName: trimmed });
    setEditingName(false);
    onNotify('Device name updated.');
  };

  const applyManualServer = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualHost.trim();
    onUpdateSettings({ manualServerUrl: trimmed });
    onReconnect(trimmed);
    onNotify(trimmed ? 'Connecting to manual LAN host...' : 'Switched back to automatic LAN host.');
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6 md:pb-12 md:pt-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            LAN Devices
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Automatic discovery via local signaling ·{' '}
            {networkInfo?.udpDiscovery === 'active'
              ? 'UDP multicast active'
              : 'WebSocket signaling active'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onReconnect()}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] whitespace-nowrap shrink-0 cursor-pointer min-h-[42px]"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Rescan / Reconnect
        </button>
      </div>

      {/* My Device Card */}
      <section className="mt-6 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs text-[var(--text-muted)]">This Device</p>
            {editingName ? (
              <form onSubmit={saveName} className="mt-1.5 flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  autoFocus
                  aria-label="Device display name"
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  className="min-w-0 max-w-full rounded-lg border border-[var(--accent)] bg-[var(--bg-elevated)] px-3 py-1.5 text-sm font-medium text-[var(--text-primary)] outline-none min-h-[38px]"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-contrast)] cursor-pointer min-h-[38px]"
                >
                  <Check className="h-3.5 w-3.5" />
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNameDraft(settings.deviceName);
                    setEditingName(false);
                  }}
                  className="rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-xs text-[var(--text-secondary)] cursor-pointer min-h-[38px]"
                >
                  Cancel
                </button>
              </form>
            ) : (
              <div className="mt-1 flex items-center gap-2">
                <h2 className="truncate text-lg font-semibold text-[var(--text-primary)]">
                  {settings.deviceName}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setNameDraft(settings.deviceName);
                    setEditingName(true);
                  }}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                  aria-label="Edit device name"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            <p className="mt-1 font-mono-tabular text-xs text-[var(--text-secondary)]">
              ID: {settings.deviceId} · Host IP: {serverIp || 'Unknown'} · Status:{' '}
              {signalingStatus}
            </p>
          </div>

          <div className="text-xs text-[var(--text-secondary)] sm:text-right">
            <p>Speaking: {getLanguageByCode(settings.speakingLanguage).name}</p>
            <p className="mt-0.5">Receiving: {getLanguageByCode(settings.defaultTargetLanguage).name}</p>
          </div>
        </div>
      </section>

      {/* Discovered Devices Grid */}
      <div className="mt-6">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">
          Discovered Devices ({otherDevices.length})
        </h2>

        {otherDevices.length === 0 ? (
          <div className="mt-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-12 text-center">
            <Wifi className="mx-auto h-6 w-6 text-[var(--text-muted)]" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium text-[var(--text-primary)]">
              Waiting for peers on this network
            </p>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
              Open VeroVox on another device connected to the same Wi-Fi/LAN. Browsers cannot scan
              arbitrary LAN IPs directly, so every device that opens this app registers securely
              with this server.
            </p>
            {networkInfo && networkInfo.interfaces.length > 0 && (
              <div className="mx-auto mt-4 max-w-sm rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 text-left text-xs">
                <p className="font-medium text-[var(--text-primary)]">Open on another device:</p>
                {networkInfo.interfaces.map((iface) => (
                  <p key={iface.address} className="mt-1 break-all font-mono-tabular text-[var(--accent)]">
                    http://{iface.address}:{networkInfo.port}
                  </p>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {otherDevices.map((dev) => (
              <article
                key={dev.deviceId}
                className="flex flex-col justify-between rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--accent)]">
                      <DeviceKindIcon kind={dev.kind} />
                    </div>
                    <span className="text-xs font-medium text-[var(--text-secondary)]">
                      {dev.status === 'in-call' ? 'In call' : 'Online'}
                    </span>
                  </div>
                  <h3 className="mt-3 truncate text-base font-semibold text-[var(--text-primary)]">
                    {dev.name}
                  </h3>
                  <p className="mt-1 truncate font-mono-tabular text-xs text-[var(--text-muted)]">
                    {dev.ip} · {dev.deviceId}
                  </p>
                  <p className="mt-2 text-xs text-[var(--text-secondary)]">
                    Speaks {getLanguageByCode(dev.speakingLanguage).name} · Hears{' '}
                    {getLanguageByCode(dev.receivingLanguage).name}
                  </p>
                </div>

                <div className="mt-5 flex items-center gap-2 border-t border-[var(--border-hairline)] pt-4">
                  <button
                    type="button"
                    disabled={dev.status === 'in-call' || inCall}
                    onClick={() => onStartCall(dev.deviceId, 'audio')}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] py-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer min-h-[42px]"
                  >
                    <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                    Audio Call
                  </button>
                  <button
                    type="button"
                    disabled={dev.status === 'in-call' || inCall}
                    onClick={() => onStartCall(dev.deviceId, 'video')}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] py-2.5 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:opacity-40 cursor-pointer min-h-[42px]"
                  >
                    <Video className="h-3.5 w-3.5" aria-hidden="true" />
                    Video Call
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Manual Host Fallback */}
      <section className="mt-6 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          Manual Server IP Connection
        </h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          If your router blocks local multicast or you want to connect to a specific VeroVox host,
          enter its address (for example <span className="font-mono-tabular">192.168.1.42:3000</span>).
          Leave blank to use the current server.
        </p>
        <form onSubmit={applyManualServer} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          <input
            type="text"
            aria-label="Manual LAN server address"
            value={manualHost}
            onChange={(e) => setManualHost(e.target.value)}
            placeholder="http://192.168.1.42:3000"
            className="flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2.5 font-mono-tabular text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)] min-h-[44px]"
          />
          <button
            type="submit"
            className="rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
          >
            Apply Host
          </button>
        </form>
      </section>
    </div>
  );
}
