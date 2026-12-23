import { useCallback, useEffect, useRef, useState } from 'react';
import { detectDeviceKind } from '../lib/storage';
import type { AppSettings, CallType, LanDevice, NetworkInfo } from '../types';

export type SignalingStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export type SignalingEventHandler = (msg: Record<string, unknown>) => void;

interface UseCallSignalingOptions {
  settings: AppSettings;
  hasAudio: boolean;
  hasVideo: boolean;
  onEvent?: SignalingEventHandler;
}

function buildSignalingUrl(manualServerUrl: string): string {
  const trimmed = manualServerUrl.trim();
  if (trimmed) {
    try {
      const parsed = new URL(trimmed.startsWith('http') || trimmed.startsWith('ws') ? trimmed : `http://${trimmed}`);
      const wsProto = parsed.protocol === 'https:' || parsed.protocol === 'wss:' ? 'wss:' : 'ws:';
      return `${wsProto}//${parsed.host}/ws/signaling`;
    } catch {
      // fall back to current origin
    }
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/signaling`;
}

export function useCallSignaling({
  settings,
  hasAudio,
  hasVideo,
  onEvent,
}: UseCallSignalingOptions) {
  const [status, setStatus] = useState<SignalingStatus>('disconnected');
  const [devices, setDevices] = useState<LanDevice[]>([]);
  const [selfDevice, setSelfDevice] = useState<LanDevice | null>(null);
  const [serverIp, setServerIp] = useState<string>('');
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const tokenRef = useRef<string | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const attemptRef = useRef(0);
  const onEventRef = useRef(onEvent);
  const settingsRef = useRef(settings);
  const hasAudioRef = useRef(hasAudio);
  const hasVideoRef = useRef(hasVideo);
  const unmountedRef = useRef(false);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    hasAudioRef.current = hasAudio;
    hasVideoRef.current = hasVideo;
  }, [hasAudio, hasVideo]);

  const send = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    const token = tokenRef.current;
    try {
      ws.send(JSON.stringify(token ? { ...payload, token } : payload));
      return true;
    } catch {
      return false;
    }
  }, []);

  const fetchNetworkInfo = useCallback(async () => {
    try {
      const res = await fetch('/api/network/info');
      if (res.ok) {
        const data = (await res.json()) as NetworkInfo;
        setNetworkInfo(data);
        if (data.primaryIp) setServerIp(data.primaryIp);
      }
    } catch {
      // Offline or unreachable
    }
  }, []);

  const connect = useCallback(() => {
    if (unmountedRef.current) return;
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
      return;
    }
    if (!navigator.onLine) {
      setStatus('disconnected');
      return;
    }

    setStatus('connecting');
    setLastError(null);
    const url = buildSignalingUrl(settingsRef.current.manualServerUrl);

    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      setStatus('error');
      setLastError('Invalid signaling server URL.');
      return;
    }

    wsRef.current = ws;

    ws.onopen = () => {
      if (unmountedRef.current) {
        ws.close();
        return;
      }
      attemptRef.current = 0;
      const cur = settingsRef.current;
      ws.send(
        JSON.stringify({
          type: 'register',
          deviceId: cur.deviceId,
          name: cur.deviceName,
          kind: detectDeviceKind(),
          speakingLanguage: cur.speakingLanguage,
          receivingLanguage: cur.defaultTargetLanguage,
          voiceMode: cur.voiceMode,
          voiceName: cur.voiceName,
          hasAudio: hasAudioRef.current,
          hasVideo: hasVideoRef.current,
        })
      );
    };

    ws.onmessage = (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(event.data) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'ping') {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'pong', ts: msg.ts }));
        }
        return;
      }

      if (msg.type === 'registered') {
        tokenRef.current = typeof msg.sessionToken === 'string' ? msg.sessionToken : null;
        if (msg.device) setSelfDevice(msg.device as LanDevice);
        if (typeof msg.serverIp === 'string') setServerIp(msg.serverIp);
        setStatus('connected');
        setLastError(null);
        return;
      }

      if (msg.type === 'devices:list' && Array.isArray(msg.devices)) {
        const list = msg.devices as LanDevice[];
        setDevices(list);
        const me = list.find((d) => d.deviceId === settingsRef.current.deviceId) ?? null;
        if (me) setSelfDevice(me);
        return;
      }

      if (msg.type === 'error' && typeof msg.message === 'string') {
        setLastError(msg.message);
      }

      onEventRef.current?.(msg);
    };

    ws.onerror = () => {
      if (wsRef.current !== ws) return;
      setStatus('error');
      setLastError('Unable to connect to the LAN signaling server.');
    };

    ws.onclose = () => {
      if (wsRef.current !== ws) return;
      wsRef.current = null;
      tokenRef.current = null;
      if (unmountedRef.current) return;
      setStatus('disconnected');
      // Capped exponential backoff reconnection (max 15s, stops looping when offline)
      if (navigator.onLine && attemptRef.current < 8) {
        const delay = Math.min(15_000, 1200 * Math.pow(1.6, attemptRef.current));
        attemptRef.current += 1;
        if (reconnectTimerRef.current !== null) window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = window.setTimeout(() => {
          reconnectTimerRef.current = null;
          connect();
        }, delay);
      }
    };
  }, []);

  const reconnectNow = useCallback((overrideServerUrl?: string) => {
    if (typeof overrideServerUrl === 'string') {
      settingsRef.current = { ...settingsRef.current, manualServerUrl: overrideServerUrl };
    }
    attemptRef.current = 0;
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (wsRef.current) {
      const oldWs = wsRef.current;
      wsRef.current = null;
      tokenRef.current = null;
      oldWs.onopen = null;
      oldWs.onmessage = null;
      oldWs.onerror = null;
      oldWs.onclose = null;
      oldWs.close();
    }
    void fetchNetworkInfo();
    connect();
  }, [connect, fetchNetworkInfo]);

  useEffect(() => {
    unmountedRef.current = false;
    void fetchNetworkInfo();
    connect();

    const onOnline = () => reconnectNow();
    window.addEventListener('online', onOnline);

    return () => {
      unmountedRef.current = true;
      window.removeEventListener('online', onOnline);
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [connect, fetchNetworkInfo, reconnectNow]);

  // Sync updated user preferences to server registry
  useEffect(() => {
    if (status !== 'connected') return;
    send({
      type: 'device:update',
      name: settings.deviceName,
      speakingLanguage: settings.speakingLanguage,
      receivingLanguage: settings.defaultTargetLanguage,
      voiceMode: settings.voiceMode,
      voiceName: settings.voiceName,
      hasAudio,
      hasVideo,
    });
  }, [
    hasAudio,
    hasVideo,
    send,
    settings.defaultTargetLanguage,
    settings.deviceName,
    settings.speakingLanguage,
    settings.voiceMode,
    settings.voiceName,
    status,
  ]);

  const inviteCall = useCallback(
    (targetDeviceId: string, callType: CallType) => {
      return send({ type: 'call:invite', targetDeviceId, callType });
    },
    [send]
  );

  const acceptCall = useCallback((callId: string) => send({ type: 'call:accept', callId }), [send]);
  const rejectCall = useCallback((callId: string) => send({ type: 'call:reject', callId }), [send]);
  const cancelCall = useCallback((callId: string) => send({ type: 'call:cancel', callId }), [send]);
  const endCall = useCallback((callId: string) => send({ type: 'call:end', callId }), [send]);

  const otherDevices = devices.filter((d) => d.deviceId !== settings.deviceId);

  return {
    status,
    devices,
    otherDevices,
    selfDevice,
    serverIp,
    networkInfo,
    lastError,
    send,
    reconnectNow,
    inviteCall,
    acceptCall,
    rejectCall,
    cancelCall,
    endCall,
  };
}
