import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineBanner() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      className="fixed bottom-20 left-4 right-4 z-50 mx-auto flex max-w-md items-center justify-center gap-2.5 rounded-xl border border-amber-500/40 bg-amber-950/95 px-4 py-2.5 text-xs font-medium text-amber-100 shadow-lg backdrop-blur-md md:bottom-5 md:left-5 md:right-auto"
      role="status"
      aria-live="polite"
    >
      <WifiOff className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
      <span>Offline mode — Phrasebook and history remain available locally.</span>
    </div>
  );
}
