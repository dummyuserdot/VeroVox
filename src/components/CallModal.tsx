import { Phone, PhoneOff, Video } from 'lucide-react';
import { getLanguageByCode } from '../data/languages';
import type { CallPhase, CallType, LanDevice } from '../types';

interface CallModalProps {
  phase: CallPhase;
  callType: CallType;
  peer: LanDevice | null;
  onAccept: () => void;
  onReject: () => void;
  onCancel: () => void;
}

export function CallModal({
  phase,
  callType,
  peer,
  onAccept,
  onReject,
  onCancel,
}: CallModalProps) {
  if ((phase !== 'incoming' && phase !== 'outgoing') || !peer) return null;

  const isIncoming = phase === 'incoming';
  const langName = getLanguageByCode(peer.receivingLanguage).name;
  const initials = (peer.name || 'VV').slice(0, 2).toUpperCase();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="call-modal-title"
    >
      <div className="w-full max-w-sm rounded-3xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-7 text-center shadow-2xl">
        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border border-[var(--accent)]/40 bg-[var(--accent-soft)] font-display text-2xl font-semibold text-[var(--accent)]">
          {initials}
        </div>

        <h2
          id="call-modal-title"
          className="mt-4 text-xl font-semibold text-[var(--text-primary)]"
        >
          {peer.name}
        </h2>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          {isIncoming
            ? `Incoming ${callType} call`
            : `Calling (${callType})...`}
        </p>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Language: {langName} · {peer.ip}
        </p>

        <div className="mt-7 flex items-center justify-center gap-4">
          {isIncoming ? (
            <>
              <button
                type="button"
                onClick={onReject}
                className="flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-rose-600 text-sm font-semibold text-white hover:bg-rose-500 cursor-pointer"
              >
                <PhoneOff className="h-4 w-4" aria-hidden="true" />
                Decline
              </button>
              <button
                type="button"
                onClick={onAccept}
                className="flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] cursor-pointer"
              >
                {callType === 'video' ? (
                  <Video className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Phone className="h-4 w-4" aria-hidden="true" />
                )}
                Accept
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onCancel}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 text-sm font-semibold text-white hover:bg-rose-500 cursor-pointer"
            >
              <PhoneOff className="h-4 w-4" aria-hidden="true" />
              Cancel Call
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
