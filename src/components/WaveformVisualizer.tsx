import { useMemo } from 'react';

interface WaveformVisualizerProps {
  inputLevel: number;
  outputLevel: number;
  isLive: boolean;
  isConnecting: boolean;
  isMuted: boolean;
}

const BAR_WEIGHTS = [
  0.22, 0.35, 0.48, 0.62, 0.78, 0.9, 1.0, 0.88, 0.74, 0.95, 0.82, 0.66, 0.92, 0.76, 0.6, 0.85,
  0.98, 0.72, 0.56, 0.42, 0.3, 0.2,
];

export function WaveformVisualizer({
  inputLevel,
  outputLevel,
  isLive,
  isConnecting,
  isMuted,
}: WaveformVisualizerProps) {
  const bars = useMemo(() => {
    const activeLevel = Math.max(isMuted ? 0 : inputLevel, outputLevel);
    const isOutputDominant = outputLevel > inputLevel && outputLevel > 0.06;

    return BAR_WEIGHTS.map((weight, idx) => {
      if (!isLive && !isConnecting) {
        return { height: Math.max(6, Math.round(weight * 14)), tone: 'idle' as const };
      }
      if (isConnecting) {
        return { height: 10 + ((idx % 4) * 5), tone: 'connecting' as const };
      }
      const waveOffset = Math.sin(idx * 0.9 + activeLevel * 10) * 0.22 + 0.78;
      const dynamicHeight = Math.round(8 + activeLevel * weight * waveOffset * 48);
      return {
        height: Math.min(56, Math.max(6, dynamicHeight)),
        tone: isOutputDominant ? ('output' as const) : activeLevel > 0.04 ? ('input' as const) : ('idle' as const),
      };
    });
  }, [inputLevel, outputLevel, isLive, isConnecting, isMuted]);

  return (
    <div
      className="flex h-16 w-full items-center justify-center gap-1.5"
      aria-hidden="true"
    >
      {bars.map((bar, idx) => {
        const bgClass =
          bar.tone === 'output'
            ? 'bg-[#5EEAD4]'
            : bar.tone === 'input'
            ? 'bg-[var(--accent)]'
            : bar.tone === 'connecting'
            ? 'bg-[var(--accent)]/45'
            : 'bg-[var(--border-strong)]';

        return (
          <span
            key={idx}
            className={`w-1.5 rounded-full transition-[transform,background-color] duration-150 ${bgClass}`}
            style={{
              height: '56px',
              transform: `scaleY(${Math.max(0.11, bar.height / 56)})`,
            }}
          />
        );
      })}
    </div>
  );
}
