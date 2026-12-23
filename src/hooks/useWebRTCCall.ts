import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CallPhase,
  CallStats,
  CallType,
  LanDevice,
  TranscriptEntry,
  VideoQualityPreset,
} from '../types';

interface UseWebRTCCallOptions {
  selectedMicId: string;
  selectedCameraId: string;
  selectedSpeakerId: string;
  speakerVolume: number;
  videoQuality: VideoQualityPreset;
  enableStunFallback: boolean;
  muteRawPeerAudioWhenTranslated: boolean;
  enableCallTranslation: boolean;
  sendSignal: (payload: Record<string, unknown>) => boolean;
  onCallEnded?: (info: {
    callId: string;
    peer: LanDevice | null;
    callType: CallType;
    durationSec: number;
    status: 'completed' | 'rejected' | 'cancelled' | 'missed' | 'ended';
    entries: TranscriptEntry[];
  }) => void;
  onNotify?: (msg: string) => void;
}

const VIDEO_CONSTRAINTS: Record<VideoQualityPreset, { width: number; height: number; frameRate: number }> = {
  low: { width: 640, height: 360, frameRate: 20 },
  balanced: { width: 1280, height: 720, frameRate: 24 },
  hd: { width: 1920, height: 1080, frameRate: 30 },
};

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

export function useWebRTCCall({
  selectedMicId,
  selectedCameraId,
  selectedSpeakerId,
  speakerVolume,
  videoQuality,
  enableStunFallback,
  muteRawPeerAudioWhenTranslated,
  enableCallTranslation,
  sendSignal,
  onCallEnded,
  onNotify,
}: UseWebRTCCallOptions) {
  const [phase, setPhase] = useState<CallPhase>('idle');
  const [callId, setCallId] = useState<string | null>(null);
  const [callType, setCallType] = useState<CallType>('audio');
  const [peer, setPeer] = useState<LanDevice | null>(null);
  const [isCaller, setIsCaller] = useState(false);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [micMuted, setMicMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [durationSec, setDurationSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<CallStats>({
    rttMs: null,
    packetLossPct: null,
    bitrateKbps: null,
    quality: 'unknown',
  });
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [remoteSpeaking, setRemoteSpeaking] = useState(false);
  const [isRecording, setIsRecording] = useState(false);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const mediaAcquirePromiseRef = useRef<Promise<MediaStream | null> | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const screenTrackRef = useRef<MediaStreamTrack | null>(null);
  const callIdRef = useRef<string | null>(null);
  const peerRef = useRef<LanDevice | null>(null);
  const callTypeRef = useRef<CallType>('audio');
  const startedAtRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const statsTimerRef = useRef<number | null>(null);
  const prevBytesRef = useRef<{ bytes: number; ts: number } | null>(null);
  const transcriptRef = useRef<TranscriptEntry[]>([]);
  const iceQueueRef = useRef<RTCIceCandidateInit[]>([]);
  const iceRestartCountRef = useRef(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const nextPlayTimeRef = useRef(0);
  const activeAudioSrcsRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const remoteAudioElRef = useRef<HTMLAudioElement | null>(null);
  const onCallEndedRef = useRef(onCallEnded);
  const onNotifyRef = useRef(onNotify);
  const sendSignalRef = useRef(sendSignal);

  useEffect(() => {
    onCallEndedRef.current = onCallEnded;
    onNotifyRef.current = onNotify;
    sendSignalRef.current = sendSignal;
  }, [onCallEnded, onNotify, sendSignal]);

  useEffect(() => {
    transcriptRef.current = transcript;
  }, [transcript]);

  useEffect(() => {
    const el = remoteAudioElRef.current;
    if (!el) return;
    el.volume = Math.max(0, Math.min(1, speakerVolume));
    el.muted = Boolean(enableCallTranslation && muteRawPeerAudioWhenTranslated);
    if (selectedSpeakerId && 'setSinkId' in el) {
      (el as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> })
        .setSinkId?.(selectedSpeakerId)
        .catch(() => undefined);
    }
  }, [speakerVolume, selectedSpeakerId, enableCallTranslation, muteRawPeerAudioWhenTranslated]);

  const stopTranslatedAudio = useCallback(() => {
    activeAudioSrcsRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // ignore
      }
    });
    activeAudioSrcsRef.current.clear();
    if (audioCtxRef.current) {
      nextPlayTimeRef.current = audioCtxRef.current.currentTime;
    }
    setRemoteSpeaking(false);
  }, []);

  const playRemoteTranslatedAudio = useCallback(
    (base64Pcm: string) => {
      try {
        if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
          try {
            audioCtxRef.current = new AudioContext({ sampleRate: 24000 });
          } catch {
            audioCtxRef.current = new AudioContext();
          }
          nextPlayTimeRef.current = audioCtxRef.current.currentTime;
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') void ctx.resume();

        const floatData = base64Pcm16ToFloat32(base64Pcm);
        if (floatData.length === 0) return;

        const buffer = ctx.createBuffer(1, floatData.length, 24000);
        buffer.copyToChannel(floatData, 0);

        const gain = ctx.createGain();
        gain.gain.value = Math.max(0, Math.min(1, speakerVolume));

        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(gain);
        gain.connect(ctx.destination);

        const now = ctx.currentTime;
        const startAt = Math.max(now + 0.02, nextPlayTimeRef.current);
        src.start(startAt);
        nextPlayTimeRef.current = startAt + buffer.duration;

        activeAudioSrcsRef.current.add(src);
        setRemoteSpeaking(true);
        src.onended = () => {
          activeAudioSrcsRef.current.delete(src);
          try {
            src.disconnect();
            gain.disconnect();
          } catch {
            // already disconnected
          }
          if (activeAudioSrcsRef.current.size === 0) setRemoteSpeaking(false);
        };
      } catch {
        // ignore decode error
      }
    },
    [speakerVolume]
  );

  const stopRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    }
    recorderRef.current = null;
    setIsRecording(false);
  }, []);

  const toggleRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      stopRecording();
      onNotifyRef.current?.('Recording saved as a local download.');
      return;
    }
    const stream = remoteStreamRef.current || localStreamRef.current;
    if (!stream || typeof MediaRecorder === 'undefined') {
      onNotifyRef.current?.('Local recording is not supported in this browser.');
      return;
    }
    try {
      recordedChunksRef.current = [];
      const rec = new MediaRecorder(stream);
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        if (recordedChunksRef.current.length === 0) return;
        const blob = new Blob(recordedChunksRef.current, { type: rec.mimeType || 'audio/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `verovox-call-${new Date().toISOString().replace(/[:.]/g, '-')}.webm`;
        a.click();
        URL.revokeObjectURL(url);
        recordedChunksRef.current = [];
      };
      rec.start();
      recorderRef.current = rec;
      setIsRecording(true);
      onNotifyRef.current?.('Call recording started (local only).');
    } catch {
      onNotifyRef.current?.('Could not start local call recording.');
    }
  }, [stopRecording]);

  const cleanupCall = useCallback(
    (finalStatus: 'completed' | 'rejected' | 'cancelled' | 'missed' | 'ended', notifyCallback = true) => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (statsTimerRef.current !== null) {
        window.clearInterval(statsTimerRef.current);
        statsTimerRef.current = null;
      }
      stopRecording();
      stopTranslatedAudio();

      if (screenTrackRef.current) {
        screenTrackRef.current.stop();
        screenTrackRef.current = null;
      }
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
      if (pcRef.current) {
        pcRef.current.ontrack = null;
        pcRef.current.onicecandidate = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.close();
        pcRef.current = null;
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => undefined);
        audioCtxRef.current = null;
      }

      const endedCallId = callIdRef.current;
      const endedPeer = peerRef.current;
      const endedType = callTypeRef.current;
      const elapsed =
        startedAtRef.current !== null
          ? Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000))
          : 0;
      const entries = transcriptRef.current;

      if (notifyCallback && endedCallId && onCallEndedRef.current) {
        onCallEndedRef.current({
          callId: endedCallId,
          peer: endedPeer,
          callType: endedType,
          durationSec: elapsed,
          status: finalStatus,
          entries,
        });
      }

      callIdRef.current = null;
      peerRef.current = null;
      mediaAcquirePromiseRef.current = null;
      startedAtRef.current = null;
      prevBytesRef.current = null;
      iceQueueRef.current = [];
      iceRestartCountRef.current = 0;
      remoteStreamRef.current = null;

      setLocalStream(null);
      setRemoteStream(null);
      setCallId(null);
      setPeer(null);
      setPhase('idle');
      setMicMuted(false);
      setCameraOff(false);
      setIsScreenSharing(false);
      setDurationSec(0);
      setStats({ rttMs: null, packetLossPct: null, bitrateKbps: null, quality: 'unknown' });
      setTranscript([]);
    },
    [stopRecording, stopTranslatedAudio]
  );

  const startStatsPolling = useCallback(() => {
    if (statsTimerRef.current !== null) window.clearInterval(statsTimerRef.current);
    statsTimerRef.current = window.setInterval(async () => {
      const pc = pcRef.current;
      if (!pc) return;
      try {
        const report = await pc.getStats();
        let rttMs: number | null = null;
        let packetsLost = 0;
        let packetsReceived = 0;
        let bytesReceived = 0;
        const now = Date.now();

        report.forEach((stat) => {
          if (stat.type === 'candidate-pair' && stat.state === 'succeeded' && typeof stat.currentRoundTripTime === 'number') {
            rttMs = Math.round(stat.currentRoundTripTime * 1000);
          }
          if (stat.type === 'inbound-rtp') {
            if (typeof stat.packetsLost === 'number') packetsLost += stat.packetsLost;
            if (typeof stat.packetsReceived === 'number') packetsReceived += stat.packetsReceived;
            if (typeof stat.bytesReceived === 'number') bytesReceived += stat.bytesReceived;
          }
        });

        let bitrateKbps: number | null = null;
        if (prevBytesRef.current) {
          const dt = (now - prevBytesRef.current.ts) / 1000;
          if (dt > 0) {
            bitrateKbps = Math.max(0, Math.round(((bytesReceived - prevBytesRef.current.bytes) * 8) / dt / 1000));
          }
        }
        prevBytesRef.current = { bytes: bytesReceived, ts: now };

        const totalPackets = packetsLost + packetsReceived;
        const packetLossPct = totalPackets > 0 ? Number(((packetsLost / totalPackets) * 100).toFixed(1)) : null;

        let quality: CallStats['quality'] = 'unknown';
        if (rttMs !== null) {
          if (rttMs < 80 && (packetLossPct ?? 0) < 2) quality = 'good';
          else if (rttMs < 200 && (packetLossPct ?? 0) < 5) quality = 'fair';
          else quality = 'poor';
        }
        setStats({ rttMs, packetLossPct, bitrateKbps, quality });
      } catch {
        // ignore stats failures
      }
    }, 2000);
  }, []);

  const acquireLocalMedia = useCallback(
    async (type: CallType): Promise<MediaStream | null> => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Media capture requires HTTPS or localhost and a modern browser.');
        return null;
      }
      const audioConstraint: MediaTrackConstraints = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        ...(selectedMicId ? { deviceId: { exact: selectedMicId } } : {}),
      };
      const preset = VIDEO_CONSTRAINTS[videoQuality];
      const videoConstraint: MediaTrackConstraints | boolean =
        type === 'video'
          ? {
              width: { ideal: preset.width },
              height: { ideal: preset.height },
              frameRate: { ideal: preset.frameRate },
              ...(selectedCameraId ? { deviceId: { exact: selectedCameraId } } : { facingMode: 'user' }),
            }
          : false;

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraint,
          video: videoConstraint,
        });
        return stream;
      } catch {
        // Graceful fallback to audio-only if camera was denied/missing on video call
        if (type === 'video') {
          try {
            const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint, video: false });
            onNotifyRef.current?.('Camera unavailable — joined with audio only.');
            return audioOnly;
          } catch {
            // fall through
          }
        }
        setError('Microphone/camera permission denied or device unavailable.');
        return null;
      }
    },
    [selectedCameraId, selectedMicId, videoQuality]
  );

  const createPeerConnection = useCallback(
    (activeCallId: string, stream: MediaStream) => {
      const iceServers: RTCIceServer[] = enableStunFallback
        ? [{ urls: 'stun:stun.l.google.com:19302' }]
        : [];

      const pc = new RTCPeerConnection({ iceServers });
      pcRef.current = pc;

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      const inbound = new MediaStream();
      remoteStreamRef.current = inbound;

      pc.ontrack = (event) => {
        const tracks = event.streams[0]?.getTracks() ?? [event.track];
        tracks.forEach((track) => {
          if (!inbound.getTracks().some((t) => t.id === track.id)) {
            inbound.addTrack(track);
          }
        });
        setRemoteStream(new MediaStream(inbound.getTracks()));
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendSignalRef.current({
            type: 'webrtc:ice',
            callId: activeCallId,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          iceRestartCountRef.current = 0;
          setPhase('active');
          setError(null);
          if (startedAtRef.current === null) {
            startedAtRef.current = Date.now();
            timerRef.current = window.setInterval(() => {
              if (startedAtRef.current !== null) {
                setDurationSec(Math.floor((Date.now() - startedAtRef.current) / 1000));
              }
            }, 500);
          }
          startStatsPolling();
        } else if (pc.connectionState === 'failed') {
          if (iceRestartCountRef.current < 3) {
            iceRestartCountRef.current += 1;
            setError(`Peer connection interrupted. Reconnecting (${iceRestartCountRef.current}/3)...`);
            pc.restartIce();
          } else {
            setError('Unable to restore peer connection. Please end and redial the call.');
          }
        } else if (pc.connectionState === 'disconnected') {
          setError('Connection unstable — waiting for peer...');
        }
      };

      return pc;
    },
    [enableStunFallback, startStatsPolling]
  );

  const flushIceQueue = useCallback(async () => {
    const pc = pcRef.current;
    if (!pc || !pc.remoteDescription) return;
    const queued = [...iceQueueRef.current];
    iceQueueRef.current = [];
    for (const cand of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {
        // ignore stale ICE candidate
      }
    }
  }, []);

  const handleSignalingEvent = useCallback(
    async (msg: Record<string, unknown>) => {
      const type = String(msg.type || '');

      if (type === 'call:ringing') {
        const cid = String(msg.callId || '');
        const ctype: CallType = msg.callType === 'video' ? 'video' : 'audio';
        const p = msg.peer as LanDevice;
        callIdRef.current = cid;
        callTypeRef.current = ctype;
        peerRef.current = p;
        setCallId(cid);
        setCallType(ctype);
        setPeer(p);
        setIsCaller(true);
        setPhase('outgoing');
        setError(null);
        setTranscript([]);
        return;
      }

      if (type === 'call:incoming') {
        const cid = String(msg.callId || '');
        const ctype: CallType = msg.callType === 'video' ? 'video' : 'audio';
        const p = msg.peer as LanDevice;
        callIdRef.current = cid;
        callTypeRef.current = ctype;
        peerRef.current = p;
        setCallId(cid);
        setCallType(ctype);
        setPeer(p);
        setIsCaller(false);
        setPhase('incoming');
        setError(null);
        setTranscript([]);
        return;
      }

      if (type === 'call:accepted') {
        const cid = String(msg.callId || '');
        const p = msg.peer as LanDevice | null;
        if (p) {
          peerRef.current = p;
          setPeer(p);
        }
        setPhase('connecting');

        if (!mediaAcquirePromiseRef.current) {
          mediaAcquirePromiseRef.current = acquireLocalMedia(callTypeRef.current);
        }
        const stream = await mediaAcquirePromiseRef.current;
        mediaAcquirePromiseRef.current = null;
        if (callIdRef.current !== cid) {
          stream?.getTracks().forEach((t) => t.stop());
          return;
        }
        if (!stream) {
          sendSignalRef.current({ type: 'call:end', callId: cid });
          cleanupCall('ended', false);
          return;
        }
        localStreamRef.current = stream;
        setLocalStream(stream);

        if (!pcRef.current) {
          createPeerConnection(cid, stream);
        }
        return;
      }

      if (type === 'call:busy') {
        onNotifyRef.current?.(`${String(msg.name || 'Device')} is currently in another call.`);
        cleanupCall('rejected', false);
        return;
      }

      if (type === 'call:error') {
        const message = String(msg.message || 'Call error.');
        setError(message);
        onNotifyRef.current?.(message);
        cleanupCall('ended', false);
        return;
      }

      if (type === 'call:ended') {
        const reason = String(msg.reason || 'ended') as 'ended' | 'rejected' | 'cancelled';
        onNotifyRef.current?.(
          reason === 'rejected'
            ? 'Call was declined.'
            : reason === 'cancelled'
            ? 'Call was cancelled.'
            : 'Call ended.'
        );
        cleanupCall(reason === 'rejected' ? 'rejected' : reason === 'cancelled' ? 'cancelled' : 'completed', true);
        return;
      }

      if (type === 'call:peer-prefs') {
        setPeer((prev) =>
          prev
            ? {
                ...prev,
                speakingLanguage: String(msg.speakingLanguage || prev.speakingLanguage),
                receivingLanguage: String(msg.receivingLanguage || prev.receivingLanguage),
                voiceMode: (msg.voiceMode as LanDevice['voiceMode']) || prev.voiceMode,
                voiceName: typeof msg.voiceName === 'string' ? msg.voiceName : prev.voiceName,
              }
            : prev
        );
        return;
      }

      if (type === 'webrtc:offer' && msg.sdp) {
        const cid = String(msg.callId || '');
        if (!pcRef.current) {
          let stream = localStreamRef.current;
          if (!stream) {
            if (!mediaAcquirePromiseRef.current) {
              mediaAcquirePromiseRef.current = acquireLocalMedia(callTypeRef.current);
            }
            stream = await mediaAcquirePromiseRef.current;
            mediaAcquirePromiseRef.current = null;
          }
          if (callIdRef.current !== cid) {
            if (stream && stream !== localStreamRef.current) {
              stream.getTracks().forEach((t) => t.stop());
            }
            return;
          }
          if (!stream) return;
          localStreamRef.current = stream;
          setLocalStream(stream);
          if (!pcRef.current) {
            createPeerConnection(cid, stream);
          }
        }
        const pc = pcRef.current;
        if (!pc) return;
        await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
        await flushIceQueue();
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sendSignalRef.current({ type: 'webrtc:answer', callId: cid, sdp: answer });
        return;
      }

      if (type === 'webrtc:answer' && msg.sdp) {
        const pc = pcRef.current;
        if (!pc) return;
        await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
        await flushIceQueue();
        return;
      }

      if (type === 'webrtc:ice' && msg.candidate) {
        const pc = pcRef.current;
        if (pc && pc.remoteDescription) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(msg.candidate as RTCIceCandidateInit));
          } catch {
            // ignore
          }
        } else {
          iceQueueRef.current.push(msg.candidate as RTCIceCandidateInit);
        }
        return;
      }

      if (type === 'call:translated-audio' && typeof msg.data === 'string') {
        playRemoteTranslatedAudio(msg.data);
        return;
      }

      if (type === 'call:interrupted') {
        stopTranslatedAudio();
        return;
      }

      if (type === 'call:transcript' && msg.entry) {
        const incoming = msg.entry as TranscriptEntry;
        setTranscript((prev) => {
          const existsIdx = prev.findIndex((e) => e.id === incoming.id);
          if (existsIdx >= 0) {
            const copy = [...prev];
            copy[existsIdx] = { ...incoming, speaker: 'remote' };
            return copy;
          }
          return [...prev, { ...incoming, speaker: 'remote' }];
        });
      }
    },
    [
      acquireLocalMedia,
      cleanupCall,
      createPeerConnection,
      flushIceQueue,
      playRemoteTranslatedAudio,
      stopTranslatedAudio,
    ]
  );

  // Trigger initial SDP offer cleanly from the caller side once pcRef is ready & phase === 'connecting'
  const isCallerRef = useRef(false);
  useEffect(() => {
    isCallerRef.current = isCaller;
  }, [isCaller]);

  useEffect(() => {
    if (phase !== 'connecting' || !isCallerRef.current || !callIdRef.current) return;
    const pc = pcRef.current;
    if (!pc || pc.localDescription) return;
    let cancelled = false;
    (async () => {
      try {
        const offer = await pc.createOffer();
        if (cancelled || !pcRef.current) return;
        await pcRef.current.setLocalDescription(offer);
        sendSignalRef.current({ type: 'webrtc:offer', callId: callIdRef.current, sdp: offer });
      } catch {
        setError('Failed to start WebRTC negotiation.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [phase, localStream]);

  const appendLocalCallTranscript = useCallback((entry: TranscriptEntry) => {
    setTranscript((prev) => {
      const idx = prev.findIndex((e) => e.id === entry.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...entry, speaker: 'local' };
        return copy;
      }
      return [...prev, { ...entry, speaker: 'local' }];
    });
  }, []);

  const toggleMic = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !micMuted;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setMicMuted(next);
  }, [micMuted]);

  const toggleCamera = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const videoTracks = stream.getVideoTracks();
    if (videoTracks.length === 0) {
      onNotifyRef.current?.('No camera track active in this call.');
      return;
    }
    const next = !cameraOff;
    videoTracks.forEach((t) => {
      t.enabled = !next;
    });
    setCameraOff(next);
  }, [cameraOff]);

  const switchCamera = useCallback(async () => {
    const stream = localStreamRef.current;
    const pc = pcRef.current;
    if (!stream || !pc || !navigator.mediaDevices?.getUserMedia) return;
    const currentTrack = stream.getVideoTracks()[0];
    const currentFacing = currentTrack?.getSettings?.().facingMode;
    const nextFacing = currentFacing === 'environment' ? 'user' : 'environment';
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: nextFacing } },
        audio: false,
      });
      const newTrack = newStream.getVideoTracks()[0];
      if (!newTrack) return;
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) await sender.replaceTrack(newTrack);
      if (currentTrack) {
        stream.removeTrack(currentTrack);
        currentTrack.stop();
      }
      stream.addTrack(newTrack);
      setLocalStream(new MediaStream(stream.getTracks()));
    } catch {
      onNotifyRef.current?.('Could not switch camera on this device.');
    }
  }, []);

  const toggleScreenShare = useCallback(async () => {
    const pc = pcRef.current;
    const stream = localStreamRef.current;
    if (!pc || !stream) return;

    if (isScreenSharing && screenTrackRef.current) {
      screenTrackRef.current.stop();
      screenTrackRef.current = null;
      const camTrack = stream.getVideoTracks()[0] ?? null;
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(camTrack);
      }
      setIsScreenSharing(false);
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      onNotifyRef.current?.('Screen sharing is not supported on this device/browser.');
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;
      screenTrackRef.current = screenTrack;
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) await sender.replaceTrack(screenTrack);
      else pc.addTrack(screenTrack, displayStream);
      screenTrack.onended = () => {
        setIsScreenSharing(false);
        const camTrack = localStreamRef.current?.getVideoTracks()[0] ?? null;
        if (sender) void sender.replaceTrack(camTrack);
        screenTrackRef.current = null;
      };
      setIsScreenSharing(true);
    } catch {
      // User cancelled screen share
    }
  }, [isScreenSharing]);

  useEffect(() => {
    return () => {
      cleanupCall('ended', false);
    };
  }, [cleanupCall]);

  return {
    phase,
    callId,
    callType,
    peer,
    isCaller,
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
    remoteAudioElRef,
    handleSignalingEvent,
    cleanupCall,
    toggleMic,
    toggleCamera,
    switchCamera,
    toggleScreenShare,
    toggleRecording,
    appendLocalCallTranscript,
    setPhase,
  };
}
