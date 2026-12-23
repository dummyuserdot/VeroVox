import { useCallback, useEffect, useRef, useState } from 'react';
import type { GlossaryEntry, TranscriptEntry } from '../types';

export type TranslatorStatus = 'idle' | 'connecting' | 'live' | 'error';

export interface TranslatorRelayConfig {
  onAudioChunk: (base64Pcm24k: string) => void;
  onTranscriptUpdate: (entry: TranscriptEntry) => void;
  onInterrupted: () => void;
  speakerName?: string;
}

interface UseLiveTranslatorOptions {
  targetLanguageCode: string;
  voiceName: string;
  echoTargetLanguage: boolean;
  glossary: GlossaryEntry[];
  selectedMicId?: string;
  speakerVolume?: number;
  relay?: TranslatorRelayConfig;
  onSessionComplete?: (entries: TranscriptEntry[], durationSec: number) => void;
}

function downsampleBuffer(
  buffer: Float32Array,
  sourceRate: number,
  targetRate: number
): Float32Array {
  if (sourceRate === targetRate) return buffer;
  const ratio = sourceRate / targetRate;
  const newLength = Math.round(buffer.length / ratio);
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i++) {
      accum += buffer[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function float32ToBase64Pcm16(floatData: Float32Array): string {
  const pcm16 = new Int16Array(floatData.length);
  for (let i = 0; i < floatData.length; i++) {
    const s = Math.max(-1, Math.min(1, floatData[i]));
    pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(pcm16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(new ArrayBuffer(len));
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const pcm16 = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
  const float32 = new Float32Array(new ArrayBuffer(pcm16.length * 4));
  for (let i = 0; i < pcm16.length; i++) {
    float32[i] = pcm16[i] / 32768;
  }
  return float32;
}

function appendSmartSpacing(existing: string, chunk: string): string {
  if (!existing) return chunk;
  if (!chunk) return existing;
  // Insert a space only when a new word starts immediately after sentence-ending punctuation
  if (/[.!?;:،۔؟]$/.test(existing) && /^[^\s.,!?;:،۔؟)\]]/.test(chunk)) {
    return `${existing} ${chunk}`;
  }
  return `${existing}${chunk}`;
}

function createAudioContextSafe(preferredRate: number): AudioContext {
  try {
    return new AudioContext({ sampleRate: preferredRate });
  } catch {
    return new AudioContext();
  }
}

export function useLiveTranslator({
  targetLanguageCode,
  voiceName,
  echoTargetLanguage,
  glossary,
  selectedMicId = '',
  speakerVolume = 1,
  relay,
  onSessionComplete,
}: UseLiveTranslatorOptions) {
  const [status, setStatus] = useState<TranslatorStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [durationSec, setDurationSec] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [inputLevel, setInputLevel] = useState(0);
  const [outputLevel, setOutputLevel] = useState(0);
  const [captureMode, setCaptureMode] = useState<'worklet' | 'script' | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const inputAnalyserRef = useRef<AnalyserNode | null>(null);
  const ownedStreamRef = useRef<MediaStream | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const isMutedRef = useRef(false);
  const targetLangRef = useRef(targetLanguageCode);
  const speakerVolumeRef = useRef(speakerVolume);
  const activeTurnIdRef = useRef<string | null>(null);
  const activeTurnEntryRef = useRef<TranscriptEntry | null>(null);
  const idleTurnTimerRef = useRef<number | null>(null);
  const runIdRef = useRef(0);
  const transcriptRef = useRef<TranscriptEntry[]>([]);
  const startTimeRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const onCompleteRef = useRef(onSessionComplete);
  const relayRef = useRef(relay);
  const statusRef = useRef<TranslatorStatus>('idle');

  useEffect(() => {
    targetLangRef.current = targetLanguageCode;
  }, [targetLanguageCode]);

  useEffect(() => {
    speakerVolumeRef.current = speakerVolume;
  }, [speakerVolume]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    onCompleteRef.current = onSessionComplete;
  }, [onSessionComplete]);

  useEffect(() => {
    relayRef.current = relay;
  }, [relay]);

  useEffect(() => {
    transcriptRef.current = transcript;
  }, [transcript]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  const stopOutputPlayback = useCallback(() => {
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    });
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
  }, []);

  const clearIdleTurnTimer = useCallback(() => {
    if (idleTurnTimerRef.current !== null) {
      window.clearTimeout(idleTurnTimerRef.current);
      idleTurnTimerRef.current = null;
    }
  }, []);

  const teardownMedia = useCallback(() => {
    clearIdleTurnTimer();
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    stopOutputPlayback();

    if (workletNodeRef.current) {
      workletNodeRef.current.port.onmessage = null;
      try {
        workletNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      workletNodeRef.current = null;
    }

    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }

    if (ownedStreamRef.current) {
      ownedStreamRef.current.getTracks().forEach((track) => track.stop());
      ownedStreamRef.current = null;
    }

    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => undefined);
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => undefined);
      outputCtxRef.current = null;
    }

    inputAnalyserRef.current = null;
    outputAnalyserRef.current = null;
    setInputLevel(0);
    setOutputLevel(0);
    setCaptureMode(null);
  }, [clearIdleTurnTimer, stopOutputPlayback]);

  const playAudioChunk = useCallback((base64Data: string) => {
    const ctx = outputCtxRef.current;
    const analyser = outputAnalyserRef.current;
    if (!ctx || ctx.state === 'closed') return;

    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const floatData = base64Pcm16ToFloat32(base64Data);
    if (floatData.length === 0) return;

    const audioBuffer = ctx.createBuffer(1, floatData.length, 24000);
    audioBuffer.copyToChannel(floatData, 0);

    const gain = ctx.createGain();
    gain.gain.value = Math.max(0, Math.min(1, speakerVolumeRef.current));

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(gain);

    if (analyser) {
      gain.connect(analyser);
    } else {
      gain.connect(ctx.destination);
    }

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.02, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + audioBuffer.duration;

    activeSourcesRef.current.add(source);
    source.onended = () => {
      activeSourcesRef.current.delete(source);
      try {
        source.disconnect();
        gain.disconnect();
      } catch {
        // already disconnected
      }
    };
  }, []);

  const startMeters = useCallback(() => {
    const inputBins = new Uint8Array(64);
    const outputBins = new Uint8Array(64);

    const tick = () => {
      if (inputAnalyserRef.current && !isMutedRef.current) {
        inputAnalyserRef.current.getByteTimeDomainData(inputBins);
        let sum = 0;
        for (let i = 0; i < inputBins.length; i++) {
          const v = (inputBins[i] - 128) / 128;
          sum += v * v;
        }
        setInputLevel(Math.min(1, Math.sqrt(sum / inputBins.length) * 3.8));
      } else {
        setInputLevel(0);
      }

      if (outputAnalyserRef.current && activeSourcesRef.current.size > 0) {
        outputAnalyserRef.current.getByteTimeDomainData(outputBins);
        let sum = 0;
        for (let i = 0; i < outputBins.length; i++) {
          const v = (outputBins[i] - 128) / 128;
          sum += v * v;
        }
        setOutputLevel(Math.min(1, Math.sqrt(sum / outputBins.length) * 3.6));
      } else {
        setOutputLevel(0);
      }

      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);
  }, []);

  const finalizeCurrentTurn = useCallback(() => {
    clearIdleTurnTimer();
    const turnId = activeTurnIdRef.current;
    if (!turnId) return;
    const prevEntry = activeTurnEntryRef.current;
    const completed = prevEntry && prevEntry.id === turnId ? { ...prevEntry, isComplete: true } : null;
    activeTurnIdRef.current = null;
    activeTurnEntryRef.current = null;
    setTranscript((prev) =>
      prev.map((item) => (item.id === turnId ? { ...item, isComplete: true } : item))
    );
    if (completed && relayRef.current) {
      relayRef.current.onTranscriptUpdate(completed);
    }
  }, [clearIdleTurnTimer]);

  const appendTranscriptText = useCallback(
    (kind: 'source' | 'translated', chunk: string) => {
      if (!chunk) return;
      clearIdleTurnTimer();

      let entry = activeTurnEntryRef.current;
      if (!entry || entry.isComplete || entry.id !== activeTurnIdRef.current) {
        const turnId = `turn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        activeTurnIdRef.current = turnId;
        entry = {
          id: turnId,
          speaker: 'local',
          speakerName: relayRef.current?.speakerName,
          sourceText: '',
          translatedText: '',
          timestamp: Date.now(),
          targetLanguageCode: targetLangRef.current,
          isComplete: false,
        };
      } else {
        entry = { ...entry };
      }

      if (kind === 'source') {
        entry.sourceText = appendSmartSpacing(entry.sourceText, chunk);
      } else {
        entry.translatedText = appendSmartSpacing(entry.translatedText, chunk);
      }
      activeTurnEntryRef.current = entry;
      const snapshot = entry;

      setTranscript((prev) => {
        const idx = prev.findIndex((item) => item.id === snapshot.id);
        if (idx === -1) return [...prev, snapshot];
        const copy = [...prev];
        copy[idx] = snapshot;
        return copy;
      });

      if (relayRef.current) {
        relayRef.current.onTranscriptUpdate(snapshot);
      }

      // Auto-finalize idle turn after 3.2s pause to prevent merging separate utterances
      idleTurnTimerRef.current = window.setTimeout(() => {
        finalizeCurrentTurn();
      }, 3200);
    },
    [clearIdleTurnTimer, finalizeCurrentTurn]
  );

  const stop = useCallback(
    (saveIfPopulated = true) => {
      runIdRef.current += 1;
      const ws = wsRef.current;
      wsRef.current = null;

      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: 'stop' }));
        } catch {
          // ignore
        }
        ws.close();
      } else if (ws) {
        ws.close();
      }

      teardownMedia();
      finalizeCurrentTurn();

      const elapsed =
        startTimeRef.current !== null
          ? Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000))
          : durationSec;
      startTimeRef.current = null;

      const finalEntries = transcriptRef.current
        .map((e) => ({
          ...e,
          sourceText: e.sourceText.trim(),
          translatedText: e.translatedText.trim(),
          isComplete: true,
        }))
        .filter((e) => e.sourceText.length > 0 || e.translatedText.length > 0);

      if (saveIfPopulated && finalEntries.length > 0 && onCompleteRef.current) {
        onCompleteRef.current(finalEntries, elapsed);
      }

      setStatus('idle');
      setIsMuted(false);
    },
    [durationSec, finalizeCurrentTurn, teardownMedia]
  );

  const start = useCallback(
    async (externalStream?: MediaStream | null) => {
      if (statusRef.current === 'connecting' || statusRef.current === 'live') return;

      if (!navigator.onLine) {
        setError(
          'You are currently offline. Online live voice translation requires an internet connection; your Phrasebook, History, and LAN calls work locally.'
        );
        setStatus('error');
        return;
      }

      const myRunId = ++runIdRef.current;
      setError(null);
      setStatus('connecting');
      setTranscript([]);
      setDurationSec(0);
      setIsMuted(false);
      activeTurnIdRef.current = null;
      activeTurnEntryRef.current = null;

      let stream: MediaStream;
      if (externalStream) {
        stream = externalStream;
      } else {
        const audioConstraint: MediaTrackConstraints = {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          ...(selectedMicId ? { deviceId: { exact: selectedMicId } } : {}),
        };
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint });
        } catch {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          } catch {
            if (myRunId !== runIdRef.current) return;
            setError(
              'Microphone access was denied or unavailable. Please allow microphone permission in your browser settings and try again.'
            );
            setStatus('error');
            return;
          }
        }
        if (myRunId !== runIdRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        ownedStreamRef.current = stream;
      }

      try {
        const inputCtx = createAudioContextSafe(16000);
        inputCtxRef.current = inputCtx;
        if (inputCtx.state === 'suspended') {
          await inputCtx.resume().catch(() => undefined);
        }
        if (myRunId !== runIdRef.current) {
          teardownMedia();
          return;
        }

        const inputAnalyser = inputCtx.createAnalyser();
        inputAnalyser.fftSize = 128;
        inputAnalyserRef.current = inputAnalyser;

        if (!relayRef.current) {
          const outputCtx = createAudioContextSafe(24000);
          outputCtxRef.current = outputCtx;
          if (outputCtx.state === 'suspended') {
            void outputCtx.resume().catch(() => undefined);
          }
          const outputAnalyser = outputCtx.createAnalyser();
          outputAnalyser.fftSize = 128;
          outputAnalyser.connect(outputCtx.destination);
          outputAnalyserRef.current = outputAnalyser;
          nextStartTimeRef.current = outputCtx.currentTime;
        }

        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${protocol}//${window.location.host}/ws/translate`);
        wsRef.current = ws;

        ws.onopen = () => {
          ws.send(
            JSON.stringify({
              type: 'start',
              targetLanguageCode,
              voiceName,
              echoTargetLanguage,
              glossary: glossary.map((g) => ({ source: g.source, target: g.target })),
            })
          );
        };

        ws.onmessage = async (event) => {
          let msg: Record<string, unknown>;
          try {
            msg = JSON.parse(event.data) as Record<string, unknown>;
          } catch {
            return;
          }

          if (msg.type === 'ready') {
            setStatus('live');
            startTimeRef.current = Date.now();
            timerRef.current = window.setInterval(() => {
              if (startTimeRef.current !== null) {
                setDurationSec(Math.floor((Date.now() - startTimeRef.current) / 1000));
              }
            }, 500);

            const sendChunk = (rawFloat: Float32Array) => {
              if (isMutedRef.current) return;
              const socket = wsRef.current;
              if (!socket || socket.readyState !== WebSocket.OPEN) return;
              const resampled = downsampleBuffer(rawFloat, inputCtx.sampleRate, 16000);
              const base64 = float32ToBase64Pcm16(resampled);
              socket.send(JSON.stringify({ type: 'audio', data: base64 }));
            };

            const source = inputCtx.createMediaStreamSource(stream);
            source.connect(inputAnalyser);

            // Prefer off-main-thread AudioWorkletNode; gracefully fall back only if unavailable
            let attachedWorklet = false;
            if ('audioWorklet' in inputCtx) {
              try {
                await inputCtx.audioWorklet.addModule('/pcm-processor.js');
                if (!wsRef.current || wsRef.current !== ws) return;
                const node = new AudioWorkletNode(inputCtx, 'pcm-capture-processor');
                workletNodeRef.current = node;
                node.port.onmessage = (ev: MessageEvent<Float32Array>) => {
                  sendChunk(ev.data);
                };
                source.connect(node);
                attachedWorklet = true;
                setCaptureMode('worklet');
              } catch {
                attachedWorklet = false;
              }
            }

            if (!attachedWorklet) {
              const processor = inputCtx.createScriptProcessor(4096, 1, 1);
              processorRef.current = processor;
              source.connect(processor);
              processor.connect(inputCtx.destination);
              processor.onaudioprocess = (e) => {
                sendChunk(e.inputBuffer.getChannelData(0));
              };
              setCaptureMode('script');
            }

            startMeters();
            return;
          }

          if (msg.type === 'inputTranscript' && typeof msg.text === 'string') {
            appendTranscriptText('source', msg.text);
            return;
          }

          if (msg.type === 'outputTranscript' && typeof msg.text === 'string') {
            appendTranscriptText('translated', msg.text);
            return;
          }

          if (msg.type === 'audio' && typeof msg.data === 'string') {
            if (relayRef.current) {
              relayRef.current.onAudioChunk(msg.data);
            } else {
              playAudioChunk(msg.data);
            }
            return;
          }

          if (msg.type === 'interrupted') {
            if (relayRef.current) {
              relayRef.current.onInterrupted();
            } else {
              stopOutputPlayback();
            }
            return;
          }

          if (msg.type === 'turnComplete') {
            finalizeCurrentTurn();
            return;
          }

          if (msg.type === 'error' && typeof msg.message === 'string') {
            setError(msg.message);
            setStatus('error');
            teardownMedia();
            if (wsRef.current) {
              wsRef.current.close();
              wsRef.current = null;
            }
            return;
          }

          if (msg.type === 'closed' && statusRef.current === 'live') {
            teardownMedia();
            finalizeCurrentTurn();
            setStatus('idle');
            wsRef.current = null;
          }
        };

        ws.onerror = () => {
          setError('Unable to reach the live translation server. Check your connection and try again.');
          setStatus('error');
          teardownMedia();
          wsRef.current = null;
        };

        ws.onclose = () => {
          if (wsRef.current === ws) {
            wsRef.current = null;
            if (statusRef.current === 'connecting' || statusRef.current === 'live') {
              teardownMedia();
              finalizeCurrentTurn();
              setStatus('idle');
            }
          }
        };
      } catch (err) {
        teardownMedia();
        setError(err instanceof Error ? err.message : 'Failed to initialize audio engine.');
        setStatus('error');
      }
    },
    [
      appendTranscriptText,
      echoTargetLanguage,
      finalizeCurrentTurn,
      glossary,
      playAudioChunk,
      selectedMicId,
      startMeters,
      stopOutputPlayback,
      targetLanguageCode,
      teardownMedia,
      voiceName,
    ]
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  const clearTranscript = useCallback(() => {
    clearIdleTurnTimer();
    setTranscript([]);
    activeTurnIdRef.current = null;
    activeTurnEntryRef.current = null;
  }, [clearIdleTurnTimer]);

  useEffect(() => {
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      teardownMedia();
    };
  }, [teardownMedia]);

  return {
    status,
    error,
    setError,
    transcript,
    durationSec,
    isMuted,
    inputLevel,
    outputLevel,
    captureMode,
    start,
    stop,
    toggleMute,
    clearTranscript,
  };
}
