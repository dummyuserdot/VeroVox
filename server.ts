import 'dotenv/config';
import express from 'express';
import http from 'http';
import https from 'https';
import os from 'os';
import dgram from 'dgram';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, Modality } from '@google/genai';
import type { LiveServerMessage } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const ENABLE_UDP_DISCOVERY = process.env.ENABLE_UDP_DISCOVERY === 'true';
const UDP_DISCOVERY_PORT = Number(process.env.UDP_DISCOVERY_PORT || 41234);
const MULTICAST_ADDR = '239.255.42.99';
const TRUST_PROXY = process.env.TRUST_PROXY === 'true';
const SSL_CERT_PATH = (process.env.SSL_CERT_PATH || '').trim();
const SSL_KEY_PATH = (process.env.SSL_KEY_PATH || '').trim();

const SERVER_INSTANCE_ID = crypto.randomUUID();
const HEARTBEAT_INTERVAL_MS = 15_000;
const STALE_TIMEOUT_MS = 40_000;
const MAX_WS_MESSAGE_BYTES = 2 * 1024 * 1024; // 2 MB cap per frame

// Dedicated module-scope v1beta client required for Live API and /voices
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const FALLBACK_VOICES = [
  { id: 'Zephyr', display_name: 'Zephyr', description: 'Clear, balanced', gender: 'female', accent: 'Neutral', language_code: '' },
  { id: 'Kore', display_name: 'Kore', description: 'Warm, articulate', gender: 'female', accent: 'Neutral', language_code: '' },
  { id: 'Aoede', display_name: 'Aoede', description: 'Natural, expressive', gender: 'female', accent: 'Neutral', language_code: '' },
  { id: 'Puck', display_name: 'Puck', description: 'Crisp, upbeat', gender: 'male', accent: 'Neutral', language_code: '' },
  { id: 'Charon', display_name: 'Charon', description: 'Calm, resonant', gender: 'male', accent: 'Neutral', language_code: '' },
  { id: 'Fenrir', display_name: 'Fenrir', description: 'Deep, steady', gender: 'male', accent: 'Neutral', language_code: '' },
];

type DeviceKind = 'desktop' | 'mobile' | 'tablet' | 'unknown';
type CallType = 'audio' | 'video';
type CallState = 'ringing' | 'active' | 'ended' | 'rejected' | 'cancelled';

interface DeviceRecord {
  deviceId: string;
  sessionToken: string;
  ws: WebSocket;
  name: string;
  ip: string;
  kind: DeviceKind;
  speakingLanguage: string;
  receivingLanguage: string;
  voiceMode: 'mirror' | 'male' | 'female' | 'natural' | 'preset';
  voiceName: string;
  hasAudio: boolean;
  hasVideo: boolean;
  lastSeen: number;
  inCallId: string | null;
  msgCountWindow: number;
  windowStart: number;
}

interface LanPeerBeacon {
  instanceId: string;
  hostname: string;
  ip: string;
  port: number;
  lastSeen: number;
}

interface CallRecord {
  callId: string;
  callerId: string;
  calleeId: string;
  callType: CallType;
  state: CallState;
  createdAt: number;
  answeredAt: number | null;
}

interface PublicDeviceInfo {
  deviceId: string;
  name: string;
  ip: string;
  kind: DeviceKind;
  speakingLanguage: string;
  receivingLanguage: string;
  voiceMode: string;
  voiceName: string;
  hasAudio: boolean;
  hasVideo: boolean;
  status: 'online' | 'in-call';
  lastSeen: number;
}

type TranslateClientMessage =
  | {
      type: 'start';
      targetLanguageCode?: string;
      echoTargetLanguage?: boolean;
      voiceName?: string;
      glossary?: Array<{ source: string; target: string }>;
    }
  | { type: 'audio'; data: string }
  | { type: 'stop' };

function sanitizeText(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function sanitizeLang(val: unknown, fallback = 'en'): string {
  if (typeof val !== 'string') return fallback;
  const cleaned = val.trim().slice(0, 12);
  return /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,4})?$/.test(cleaned) ? cleaned : fallback;
}

function sanitizeDeviceId(val: unknown): string {
  if (typeof val !== 'string') return '';
  const cleaned = val.trim();
  return /^[a-zA-Z0-9_-]{8,64}$/.test(cleaned) ? cleaned : '';
}

function isLoopbackIp(ip: string): boolean {
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

function normalizeClientIp(req: http.IncomingMessage): string {
  const remote = req.socket.remoteAddress || 'unknown';
  const fwd = req.headers['x-forwarded-for'];
  const allowProxyHeader = TRUST_PROXY || isLoopbackIp(remote);
  const raw =
    allowProxyHeader && fwd
      ? Array.isArray(fwd)
        ? fwd[0]
        : typeof fwd === 'string'
        ? fwd.split(',')[0].trim()
        : remote
      : remote;
  return raw.replace(/^::ffff:/, '');
}

function getLocalInterfaces(): Array<{ name: string; address: string; netmask: string; family: string }> {
  const nets = os.networkInterfaces();
  const result: Array<{ name: string; address: string; netmask: string; family: string }> = [];
  for (const [name, list] of Object.entries(nets)) {
    if (!list) continue;
    for (const iface of list) {
      if (iface.family === 'IPv4' && !iface.internal) {
        result.push({
          name,
          address: iface.address,
          netmask: iface.netmask,
          family: iface.family,
        });
      }
    }
  }
  return result;
}

function safeSend(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // socket closing
    }
  }
}

function formatErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(raw)) {
    return 'Unable to authenticate with the translation service. Please check your API key in Settings > Secrets.';
  }
  if (/RESOURCE_EXHAUSTED|quota|429/i.test(raw)) {
    return 'Translation quota reached. Please try again shortly or verify your billing tier in Settings > Secrets.';
  }
  return raw || 'Live translation connection error.';
}

async function probeLocalEndpoint(urlStr: string | undefined): Promise<{
  configured: boolean;
  reachable: boolean;
  endpoint: string;
}> {
  const trimmed = (urlStr || '').trim();
  if (!trimmed) {
    return { configured: false, reachable: false, endpoint: '' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { configured: true, reachable: false, endpoint: trimmed };
    }
  } catch {
    return { configured: true, reachable: false, endpoint: trimmed };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch(parsed.toString(), { method: 'GET', signal: controller.signal });
    if (!res.ok) {
      return { configured: true, reachable: false, endpoint: parsed.origin };
    }
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      try {
        const body = (await res.json()) as { ready?: unknown; ok?: unknown };
        if (typeof body.ready === 'boolean') {
          return { configured: true, reachable: body.ready, endpoint: parsed.origin };
        }
        if (typeof body.ok === 'boolean') {
          return { configured: true, reachable: body.ok, endpoint: parsed.origin };
        }
      } catch {
        return { configured: true, reachable: false, endpoint: parsed.origin };
      }
    }
    return { configured: true, reachable: true, endpoint: parsed.origin };
  } catch {
    return { configured: true, reachable: false, endpoint: parsed.origin };
  } finally {
    clearTimeout(timer);
  }
}

function resolveStageUrl(specificUrl: string | undefined, baseUrl: string | undefined, stagePath: string): string {
  const specific = (specificUrl || '').trim();
  if (specific) return specific;
  const base = (baseUrl || '').trim().replace(/\/+$/, '');
  if (!base) return '';
  return `${base}${stagePath}`;
}

function toPublicDevice(d: DeviceRecord): PublicDeviceInfo {
  return {
    deviceId: d.deviceId,
    name: d.name,
    ip: d.ip,
    kind: d.kind,
    speakingLanguage: d.speakingLanguage,
    receivingLanguage: d.receivingLanguage,
    voiceMode: d.voiceMode,
    voiceName: d.voiceName,
    hasAudio: d.hasAudio,
    hasVideo: d.hasVideo,
    status: d.inCallId ? 'in-call' : 'online',
    lastSeen: d.lastSeen,
  };
}

async function startServer() {
  if (Boolean(SSL_CERT_PATH) !== Boolean(SSL_KEY_PATH)) {
    throw new Error('Both SSL_CERT_PATH and SSL_KEY_PATH must be set together to enable native HTTPS.');
  }
  let tlsOptions: https.ServerOptions | null = null;
  if (SSL_CERT_PATH && SSL_KEY_PATH) {
    tlsOptions = {
      cert: fs.readFileSync(SSL_CERT_PATH),
      key: fs.readFileSync(SSL_KEY_PATH),
    };
  }
  const tlsEnabled = tlsOptions !== null;
  const protocol: 'http' | 'https' = tlsEnabled ? 'https' : 'http';

  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=(self)');
    next();
  });
  app.use(express.json({ limit: '256kb' }));
  app.use((err: { type?: string; status?: number }, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err?.type === 'entity.parse.failed' || err?.status === 400) {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    next(err);
  });

  const devices = new Map<string, DeviceRecord>();
  const calls = new Map<string, CallRecord>();
  const lanServers = new Map<string, LanPeerBeacon>();

  let udpStatus: 'disabled' | 'active' | 'unavailable' = 'disabled';
  let udpSocket: dgram.Socket | null = null;

  if (ENABLE_UDP_DISCOVERY) {
    try {
      const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      sock.on('error', () => {
        udpStatus = 'unavailable';
      });
      sock.on('message', (msg, rinfo) => {
        try {
          const data = JSON.parse(msg.toString()) as Partial<LanPeerBeacon> & { app?: string };
          if (data.app !== 'verovox' || !data.instanceId || data.instanceId === SERVER_INSTANCE_ID) {
            return;
          }
          lanServers.set(data.instanceId, {
            instanceId: String(data.instanceId).slice(0, 64),
            hostname: sanitizeText(data.hostname, 64, rinfo.address),
            ip: rinfo.address,
            port: Number(data.port) || PORT,
            lastSeen: Date.now(),
          });
        } catch {
          // ignore malformed UDP packets
        }
      });
      sock.bind(UDP_DISCOVERY_PORT, () => {
        try {
          sock.addMembership(MULTICAST_ADDR);
          udpStatus = 'active';
        } catch {
          // Multicast unavailable on this router/container
          udpStatus = 'unavailable';
        }
      });
      udpSocket = sock;

      setInterval(() => {
        if (!udpSocket || udpStatus !== 'active') return;
        const payload = Buffer.from(
          JSON.stringify({
            app: 'verovox',
            instanceId: SERVER_INSTANCE_ID,
            hostname: os.hostname(),
            port: PORT,
          })
        );
        try {
          udpSocket.send(payload, 0, payload.length, UDP_DISCOVERY_PORT, MULTICAST_ADDR);
        } catch {
          // ignore transient UDP send failure
        }
        const now = Date.now();
        for (const [id, peer] of lanServers.entries()) {
          if (now - peer.lastSeen > STALE_TIMEOUT_MS) lanServers.delete(id);
        }
      }, 10_000).unref();
    } catch {
      udpStatus = 'unavailable';
    }
  }

  // REST Endpoints
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      protocol,
      tlsEnabled,
      hasApiKey: Boolean(process.env.GEMINI_API_KEY),
      connectedDevices: devices.size,
      activeCalls: Array.from(calls.values()).filter((c) => c.state === 'active' || c.state === 'ringing').length,
      udpDiscovery: udpStatus,
    });
  });

  app.get('/api/network/info', (_req, res) => {
    const interfaces = getLocalInterfaces();
    const primaryIp = interfaces[0]?.address || '127.0.0.1';
    res.json({
      instanceId: SERVER_INSTANCE_ID,
      hostname: os.hostname(),
      platform: os.platform(),
      port: PORT,
      protocol,
      tlsEnabled,
      primaryIp,
      interfaces,
      udpDiscovery: udpStatus,
      multicastAddress: ENABLE_UDP_DISCOVERY ? MULTICAST_ADDR : null,
      lanServers: Array.from(lanServers.values()),
      deviceCount: devices.size,
    });
  });

  app.get('/api/local-ai/status', async (_req, res) => {
    const baseUrl = process.env.LOCAL_AI_URL;
    const [asr, translate, tts, vad] = await Promise.all([
      probeLocalEndpoint(resolveStageUrl(process.env.LOCAL_ASR_URL, baseUrl, '/health/asr')),
      probeLocalEndpoint(resolveStageUrl(process.env.LOCAL_TRANSLATE_URL, baseUrl, '/health/translate')),
      probeLocalEndpoint(resolveStageUrl(process.env.LOCAL_TTS_URL, baseUrl, '/health/tts')),
      probeLocalEndpoint(resolveStageUrl(process.env.LOCAL_VAD_URL, baseUrl, '/health/vad')),
    ]);

    const localReady = asr.reachable && translate.reachable && tts.reachable;
    res.json({
      onlineAiAvailable: Boolean(process.env.GEMINI_API_KEY),
      onlineProvider: 'Gemini Live Translation (gemini-4-live-translate)',
      localAiReady: localReady,
      stages: {
        vad: {
          ...vad,
          recommended: ['WebRTC VAD (BSD-3)', 'Silero VAD (MIT)'],
        },
        asr: {
          ...asr,
          recommended: ['whisper.cpp (MIT)', 'faster-whisper (MIT)'],
        },
        translate: {
          ...translate,
          recommended: ['Argos Translate (MIT)', 'M2M100 (MIT)', 'NLLB-200 (CC-BY-NC 4.0 — non-commercial)'],
        },
        tts: {
          ...tts,
          recommended: ['Piper TTS (MIT)', 'Browser SpeechSynthesis fallback'],
        },
      },
    });
  });

  let cachedVoices: Array<{
    id: string;
    display_name: string;
    description: string;
    gender: string;
    accent: string;
    language_code: string;
  }> | null = null;
  let cachedVoicesAt = 0;

  app.get('/api/voices', async (_req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.json({ voices: FALLBACK_VOICES, source: 'preset' });
      return;
    }

    if (cachedVoices && Date.now() - cachedVoicesAt < 10 * 60 * 1000) {
      res.json({ voices: cachedVoices, source: 'live' });
      return;
    }

    try {
      const response = await liveAi.voices.list({
        type: ['prebuilt'],
        page_size: 80,
      });
      const voices = (response.voices ?? [])
        .filter((v): v is typeof v & { id: string } => typeof v.id === 'string' && v.id.length > 0 && !v.id.startsWith('voice_') && !v.id.startsWith('voicekey_'))
        .slice(0, 48)
        .map((v) => ({
          id: v.id,
          display_name: v.display_name || v.id,
          description: v.description || '',
          gender: v.gender || 'unknown',
          accent: v.accent || '',
          language_code: v.language_code || '',
        }));

      if (voices.length > 0) {
        cachedVoices = voices;
        cachedVoicesAt = Date.now();
        res.json({ voices, source: 'live' });
      } else {
        res.json({ voices: FALLBACK_VOICES, source: 'preset' });
      }
    } catch {
      res.json({ voices: cachedVoices ?? FALLBACK_VOICES, source: cachedVoices ? 'live' : 'preset' });
    }
  });

  const server: http.Server = tlsOptions
    ? (https.createServer(tlsOptions, app) as unknown as http.Server)
    : http.createServer(app);
  const translateWss = new WebSocketServer({ noServer: true, maxPayload: MAX_WS_MESSAGE_BYTES });
  const signalingWss = new WebSocketServer({ noServer: true, maxPayload: MAX_WS_MESSAGE_BYTES });

  server.on('upgrade', (request, socket, head) => {
    let pathname = '/';
    try {
      pathname = new URL(request.url || '/', `${protocol}://${request.headers.host || 'localhost'}`).pathname;
    } catch {
      socket.destroy();
      return;
    }
    if (pathname === '/ws/translate') {
      translateWss.handleUpgrade(request, socket, head, (ws) => {
        translateWss.emit('connection', ws, request);
      });
      return;
    }
    if (pathname === '/ws/signaling') {
      signalingWss.handleUpgrade(request, socket, head, (ws) => {
        signalingWss.emit('connection', ws, request);
      });
      return;
    }
    // Non-matching paths (like Vite's vite-hmr / vite-ping) are left to Vite's listener.
  });

  // ---------------------------------------------------------------------------
  // 1. Live Speech-to-Speech Translation WebSocket (/ws/translate)
  //    Includes sessionGen guard to prevent stop-during-connect race conditions.
  // ---------------------------------------------------------------------------
  translateWss.on('connection', (clientWs) => {
    let activeSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let sessionGen = 0;

    const closeActiveSession = () => {
      sessionGen += 1;
      const session = activeSession;
      activeSession = null;
      if (session) {
        try {
          session.close();
        } catch {
          // already closed
        }
      }
    };

    clientWs.on('message', async (raw) => {
      let msg: TranslateClientMessage;
      try {
        msg = JSON.parse(raw.toString()) as TranslateClientMessage;
      } catch {
        safeSend(clientWs, { type: 'error', message: 'Invalid message payload.' });
        return;
      }

      if (msg.type === 'start') {
        closeActiveSession();
        const myGen = sessionGen;

        if (!process.env.GEMINI_API_KEY) {
          safeSend(clientWs, {
            type: 'error',
            message:
              'API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets to enable online live voice translation.',
          });
          return;
        }

        const targetLanguageCode = sanitizeLang(msg.targetLanguageCode, 'es');
        const echoTargetLanguage = Boolean(msg.echoTargetLanguage);
        const voiceName = sanitizeText(msg.voiceName, 80);

        const usePresetVoice =
          voiceName.length > 0 &&
          !voiceName.startsWith('voice_') &&
          !voiceName.startsWith('voicekey_');

        const glossaryItems = Array.isArray(msg.glossary)
          ? msg.glossary
              .filter(
                (item) =>
                  item &&
                  typeof item.source === 'string' &&
                  typeof item.target === 'string' &&
                  item.source.trim().length > 0 &&
                  item.target.trim().length > 0
              )
              .slice(0, 25)
          : [];

        const systemInstruction =
          glossaryItems.length > 0
            ? `Use these preferred glossary translations when relevant: ${glossaryItems
                .map((g) => `"${sanitizeText(g.source, 60)}" -> "${sanitizeText(g.target, 60)}"`)
                .join('; ')}.`
            : undefined;

        safeSend(clientWs, { type: 'status', status: 'connecting' });

        try {
          const config: Record<string, unknown> = {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            translationConfig: {
              targetLanguageCode,
              echoTargetLanguage,
            },
          };

          if (usePresetVoice) {
            config.speechConfig = {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            };
          }

          if (systemInstruction) {
            config.systemInstruction = systemInstruction;
          }

          const session = await liveAi.live.connect({
            model: 'gemini-4-live-translate',
            config: config as never,
            callbacks: {
              onopen: () => {
                if (myGen !== sessionGen) return;
                safeSend(clientWs, {
                  type: 'ready',
                  targetLanguageCode,
                  voiceName: usePresetVoice ? voiceName : 'mirror',
                });
              },
              onmessage: (message: LiveServerMessage) => {
                if (myGen !== sessionGen) return;
                const content = message.serverContent;
                if (!content) return;

                if (content.inputTranscription?.text) {
                  safeSend(clientWs, {
                    type: 'inputTranscript',
                    text: content.inputTranscription.text,
                  });
                }

                if (content.outputTranscription?.text) {
                  safeSend(clientWs, {
                    type: 'outputTranscript',
                    text: content.outputTranscription.text,
                  });
                }

                for (const part of content.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    safeSend(clientWs, {
                      type: 'audio',
                      data: part.inlineData.data,
                    });
                  }
                }

                if (content.interrupted) {
                  safeSend(clientWs, { type: 'interrupted' });
                }

                if (content.turnComplete) {
                  safeSend(clientWs, { type: 'turnComplete' });
                }
              },
              onerror: (err: unknown) => {
                if (myGen !== sessionGen) return;
                safeSend(clientWs, {
                  type: 'error',
                  message: formatErrorMessage(err),
                });
              },
              onclose: (event: { code?: number; reason?: string }) => {
                if (myGen !== sessionGen) return;
                if (activeSession === session) {
                  activeSession = null;
                }
                safeSend(clientWs, {
                  type: 'closed',
                  code: event?.code,
                  reason: event?.reason || '',
                });
              },
            },
          });

          // Race-condition fix: if client stopped or disconnected while connect() was pending, close immediately.
          if (myGen !== sessionGen || clientWs.readyState !== WebSocket.OPEN) {
            try {
              session.close();
            } catch {
              // ignore
            }
            return;
          }

          activeSession = session;
        } catch (err) {
          if (myGen !== sessionGen) return;
          safeSend(clientWs, {
            type: 'error',
            message: formatErrorMessage(err),
          });
        }
        return;
      }

      if (msg.type === 'audio') {
        if (
          activeSession &&
          typeof msg.data === 'string' &&
          msg.data.length > 0 &&
          msg.data.length <= 256 * 1024
        ) {
          try {
            activeSession.sendRealtimeInput({
              audio: {
                data: msg.data,
                mimeType: 'audio/pcm;rate=16000',
              },
            });
          } catch (err) {
            safeSend(clientWs, {
              type: 'error',
              message: formatErrorMessage(err),
            });
          }
        }
        return;
      }

      if (msg.type === 'stop') {
        closeActiveSession();
        safeSend(clientWs, { type: 'stopped' });
      }
    });

    clientWs.on('close', closeActiveSession);
    clientWs.on('error', closeActiveSession);
  });

  // ---------------------------------------------------------------------------
  // 2. LAN Device Registry & WebRTC Call Signaling WebSocket (/ws/signaling)
  // ---------------------------------------------------------------------------
  const broadcastDeviceList = () => {
    const list = Array.from(devices.values()).map(toPublicDevice);
    const payload = JSON.stringify({ type: 'devices:list', devices: list });
    for (const dev of devices.values()) {
      if (dev.ws.readyState === WebSocket.OPEN) {
        try {
          dev.ws.send(payload);
        } catch {
          // ignore
        }
      }
    }
  };

  const endCallRecord = (callId: string, reason: CallState, notifyId?: string) => {
    const call = calls.get(callId);
    if (!call) return;
    call.state = reason;

    const caller = devices.get(call.callerId);
    const callee = devices.get(call.calleeId);
    if (caller && caller.inCallId === callId) caller.inCallId = null;
    if (callee && callee.inCallId === callId) callee.inCallId = null;

    if (caller && caller.deviceId !== notifyId) {
      safeSend(caller.ws, { type: 'call:ended', callId, reason });
    }
    if (callee && callee.deviceId !== notifyId) {
      safeSend(callee.ws, { type: 'call:ended', callId, reason });
    }
    calls.delete(callId);
    broadcastDeviceList();
  };

  // Heartbeat & stale device cleanup
  setInterval(() => {
    const now = Date.now();
    let changed = false;
    for (const [id, dev] of devices.entries()) {
      if (dev.ws.readyState !== WebSocket.OPEN || now - dev.lastSeen > STALE_TIMEOUT_MS) {
        if (dev.inCallId) {
          endCallRecord(dev.inCallId, 'ended', id);
        }
        try {
          dev.ws.terminate();
        } catch {
          // ignore
        }
        devices.delete(id);
        changed = true;
      } else {
        safeSend(dev.ws, { type: 'ping', ts: now });
      }
    }
    if (changed) broadcastDeviceList();
  }, HEARTBEAT_INTERVAL_MS).unref();

  signalingWss.on('connection', (ws, req) => {
    const clientIp = normalizeClientIp(req);
    let registeredId: string | null = null;
    let sessionToken: string | null = null;

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        safeSend(ws, { type: 'error', message: 'Malformed signaling message.' });
        return;
      }

      if (!msg || typeof msg.type !== 'string') return;

      // Basic per-device rate limit (skipping high-frequency translated audio chunks)
      if (registeredId) {
        const self = devices.get(registeredId);
        if (self) {
          self.lastSeen = Date.now();
          if (msg.type !== 'call:translated-audio' && msg.type !== 'pong') {
            const now = Date.now();
            if (now - self.windowStart > 2000) {
              self.windowStart = now;
              self.msgCountWindow = 0;
            }
            self.msgCountWindow += 1;
            if (self.msgCountWindow > 80) {
              safeSend(ws, { type: 'error', message: 'Rate limit exceeded.' });
              return;
            }
          }
        }
      }

      if (msg.type === 'pong') {
        return;
      }

      if (msg.type === 'register') {
        const deviceId = sanitizeDeviceId(msg.deviceId);
        if (!deviceId) {
          safeSend(ws, { type: 'error', message: 'Invalid device ID.' });
          return;
        }

        // Replace any previous stale socket for this exact deviceId (block cross-IP hijack of an active session)
        const existing = devices.get(deviceId);
        if (existing && existing.ws !== ws) {
          if (existing.ws.readyState === WebSocket.OPEN && existing.ip !== clientIp) {
            safeSend(ws, { type: 'error', message: 'Device ID is currently active on another address.' });
            return;
          }
          if (existing.inCallId) {
            endCallRecord(existing.inCallId, 'ended', deviceId);
          }
          try {
            existing.ws.close(1000, 'Replaced by newer connection');
          } catch {
            // ignore
          }
        }

        const kindRaw = String(msg.kind || 'desktop');
        const kind: DeviceKind =
          kindRaw === 'mobile' || kindRaw === 'tablet' || kindRaw === 'desktop' ? kindRaw : 'desktop';
        const voiceModeRaw = String(msg.voiceMode || 'mirror');
        const voiceMode =
          voiceModeRaw === 'male' ||
          voiceModeRaw === 'female' ||
          voiceModeRaw === 'natural' ||
          voiceModeRaw === 'preset'
            ? voiceModeRaw
            : 'mirror';

        sessionToken = crypto.randomBytes(24).toString('hex');
        registeredId = deviceId;

        const record: DeviceRecord = {
          deviceId,
          sessionToken,
          ws,
          name: sanitizeText(msg.name, 40, `Device-${deviceId.slice(0, 4)}`),
          ip: clientIp,
          kind,
          speakingLanguage: sanitizeLang(msg.speakingLanguage, 'en'),
          receivingLanguage: sanitizeLang(msg.receivingLanguage, 'en'),
          voiceMode,
          voiceName: sanitizeText(msg.voiceName, 80),
          hasAudio: Boolean(msg.hasAudio ?? true),
          hasVideo: Boolean(msg.hasVideo ?? false),
          lastSeen: Date.now(),
          inCallId: null,
          msgCountWindow: 0,
          windowStart: Date.now(),
        };

        devices.set(deviceId, record);
        safeSend(ws, {
          type: 'registered',
          device: toPublicDevice(record),
          sessionToken,
          serverIp: getLocalInterfaces()[0]?.address || '127.0.0.1',
        });
        broadcastDeviceList();
        return;
      }

      // All subsequent signaling messages require a valid registered device + session token
      if (!registeredId || !sessionToken) {
        safeSend(ws, { type: 'error', message: 'Device must register first.' });
        return;
      }
      const self = devices.get(registeredId);
      if (!self || self.sessionToken !== sessionToken) {
        safeSend(ws, { type: 'error', message: 'Invalid signaling session.' });
        return;
      }
      if (msg.token !== sessionToken) {
        safeSend(ws, { type: 'error', message: 'Unauthorized signaling request.' });
        return;
      }

      if (msg.type === 'device:update') {
        if (typeof msg.name === 'string') self.name = sanitizeText(msg.name, 40, self.name);
        if (typeof msg.speakingLanguage === 'string') {
          self.speakingLanguage = sanitizeLang(msg.speakingLanguage, self.speakingLanguage);
        }
        if (typeof msg.receivingLanguage === 'string') {
          self.receivingLanguage = sanitizeLang(msg.receivingLanguage, self.receivingLanguage);
        }
        if (typeof msg.voiceMode === 'string') {
          const vm = msg.voiceMode;
          if (vm === 'mirror' || vm === 'male' || vm === 'female' || vm === 'natural' || vm === 'preset') {
            self.voiceMode = vm;
          }
        }
        if (typeof msg.voiceName === 'string') self.voiceName = sanitizeText(msg.voiceName, 80);
        if (typeof msg.hasAudio === 'boolean') self.hasAudio = msg.hasAudio;
        if (typeof msg.hasVideo === 'boolean') self.hasVideo = msg.hasVideo;

        // If currently in a call, notify peer immediately about updated language/voice preference
        if (self.inCallId) {
          const call = calls.get(self.inCallId);
          if (call) {
            const peerId = call.callerId === self.deviceId ? call.calleeId : call.callerId;
            const peer = devices.get(peerId);
            if (peer) {
              safeSend(peer.ws, {
                type: 'call:peer-prefs',
                callId: call.callId,
                fromDeviceId: self.deviceId,
                speakingLanguage: self.speakingLanguage,
                receivingLanguage: self.receivingLanguage,
                voiceMode: self.voiceMode,
                voiceName: self.voiceName,
              });
            }
          }
        }
        broadcastDeviceList();
        return;
      }

      if (msg.type === 'call:invite') {
        const targetId = sanitizeDeviceId(msg.targetDeviceId);
        const callType: CallType = msg.callType === 'video' ? 'video' : 'audio';

        if (!targetId || targetId === self.deviceId) {
          safeSend(ws, { type: 'call:error', message: 'Invalid call recipient.' });
          return;
        }
        if (self.inCallId) {
          safeSend(ws, { type: 'call:error', message: 'You are already in a call.' });
          return;
        }
        const target = devices.get(targetId);
        if (!target) {
          safeSend(ws, { type: 'call:error', message: 'Recipient device is offline.' });
          return;
        }
        if (target.inCallId) {
          safeSend(ws, { type: 'call:busy', targetDeviceId: targetId, name: target.name });
          return;
        }

        const callId = crypto.randomUUID();
        const record: CallRecord = {
          callId,
          callerId: self.deviceId,
          calleeId: target.deviceId,
          callType,
          state: 'ringing',
          createdAt: Date.now(),
          answeredAt: null,
        };
        calls.set(callId, record);
        self.inCallId = callId;
        target.inCallId = callId;

        safeSend(ws, {
          type: 'call:ringing',
          callId,
          callType,
          peer: toPublicDevice(target),
        });
        safeSend(target.ws, {
          type: 'call:incoming',
          callId,
          callType,
          peer: toPublicDevice(self),
        });
        broadcastDeviceList();
        return;
      }

      if (msg.type === 'call:accept' || msg.type === 'call:reject' || msg.type === 'call:cancel' || msg.type === 'call:end') {
        const callId = typeof msg.callId === 'string' ? msg.callId : '';
        const call = calls.get(callId);
        if (!call || (call.callerId !== self.deviceId && call.calleeId !== self.deviceId)) {
          return;
        }

        if (msg.type === 'call:accept' && call.calleeId === self.deviceId && call.state === 'ringing') {
          call.state = 'active';
          call.answeredAt = Date.now();
          const caller = devices.get(call.callerId);
          if (caller) {
            safeSend(caller.ws, {
              type: 'call:accepted',
              callId,
              callType: call.callType,
              peer: toPublicDevice(self),
            });
          }
          safeSend(ws, {
            type: 'call:accepted',
            callId,
            callType: call.callType,
            peer: caller ? toPublicDevice(caller) : null,
          });
          broadcastDeviceList();
          return;
        }

        if (msg.type === 'call:reject' && call.calleeId === self.deviceId) {
          endCallRecord(callId, 'rejected', self.deviceId);
          return;
        }
        if (msg.type === 'call:cancel' && call.callerId === self.deviceId) {
          endCallRecord(callId, 'cancelled', self.deviceId);
          return;
        }
        endCallRecord(callId, 'ended', self.deviceId);
        return;
      }

      // Authorized peer-to-peer WebRTC & translated media relay inside an active call
      if (
        msg.type === 'webrtc:offer' ||
        msg.type === 'webrtc:answer' ||
        msg.type === 'webrtc:ice' ||
        msg.type === 'call:transcript' ||
        msg.type === 'call:translated-audio' ||
        msg.type === 'call:interrupted'
      ) {
        const callId = typeof msg.callId === 'string' ? msg.callId : '';
        const call = calls.get(callId);
        if (!call || (call.callerId !== self.deviceId && call.calleeId !== self.deviceId)) {
          return;
        }
        const peerId = call.callerId === self.deviceId ? call.calleeId : call.callerId;
        const peer = devices.get(peerId);
        if (!peer) {
          endCallRecord(callId, 'ended', self.deviceId);
          return;
        }

        // Media, transcripts, and interruptions require an accepted/active call
        if (
          (msg.type === 'call:translated-audio' ||
            msg.type === 'call:transcript' ||
            msg.type === 'call:interrupted') &&
          call.state !== 'active'
        ) {
          return;
        }
        if (
          (msg.type === 'webrtc:offer' ||
            msg.type === 'webrtc:answer' ||
            msg.type === 'webrtc:ice') &&
          call.state !== 'active' &&
          call.state !== 'ringing'
        ) {
          return;
        }

        // Explicitly construct whitelisted relay payload per message type
        if (msg.type === 'webrtc:offer' || msg.type === 'webrtc:answer') {
          if (!msg.sdp || typeof msg.sdp !== 'object') return;
          safeSend(peer.ws, {
            type: msg.type,
            callId,
            sdp: msg.sdp,
            fromDeviceId: self.deviceId,
          });
        } else if (msg.type === 'webrtc:ice') {
          if (!msg.candidate || typeof msg.candidate !== 'object') return;
          safeSend(peer.ws, {
            type: 'webrtc:ice',
            callId,
            candidate: msg.candidate,
            fromDeviceId: self.deviceId,
          });
        } else if (msg.type === 'call:translated-audio') {
          if (typeof msg.data !== 'string' || msg.data.length === 0 || msg.data.length > 512 * 1024) {
            return;
          }
          safeSend(peer.ws, {
            type: 'call:translated-audio',
            callId,
            data: msg.data,
            fromDeviceId: self.deviceId,
          });
        } else if (msg.type === 'call:transcript') {
          if (!msg.entry || typeof msg.entry !== 'object') return;
          const rawEntry = msg.entry as Record<string, unknown>;
          safeSend(peer.ws, {
            type: 'call:transcript',
            callId,
            fromDeviceId: self.deviceId,
            entry: {
              id: sanitizeText(rawEntry.id, 64, `${Date.now()}`),
              sourceText: sanitizeText(rawEntry.sourceText, 2000),
              translatedText: sanitizeText(rawEntry.translatedText, 2000),
              sourceLanguageCode: typeof rawEntry.sourceLanguageCode === 'string' ? sanitizeLang(rawEntry.sourceLanguageCode, 'en') : undefined,
              targetLanguageCode: sanitizeLang(rawEntry.targetLanguageCode, 'en'),
              timestamp: typeof rawEntry.timestamp === 'number' && Number.isFinite(rawEntry.timestamp) ? rawEntry.timestamp : Date.now(),
              speaker: 'remote',
              speakerName: self.name,
              isComplete: Boolean(rawEntry.isComplete),
            },
          });
        } else if (msg.type === 'call:interrupted') {
          safeSend(peer.ws, {
            type: 'call:interrupted',
            callId,
            fromDeviceId: self.deviceId,
          });
        }
      }
    });

    ws.on('close', () => {
      if (registeredId) {
        const cur = devices.get(registeredId);
        if (cur && cur.ws === ws) {
          if (cur.inCallId) {
            endCallRecord(cur.inCallId, 'ended', registeredId);
          }
          devices.delete(registeredId);
          broadcastDeviceList();
        }
      }
    });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true' ? { server } : false,
        ws: { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled API error:', err instanceof Error ? err.message : String(err));
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error.' });
    }
  });

  server.listen(PORT, '0.0.0.0', () => {
    const ips = getLocalInterfaces().map((i) => `${protocol}://${i.address}:${PORT}`);
    console.log(`VeroVox server listening on ${protocol}://localhost:${PORT}${tlsEnabled ? ' (TLS enabled)' : ''}`);
    if (ips.length > 0) {
      console.log(`LAN access URLs: ${ips.join(', ')}`);
    }
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason instanceof Error ? reason.message : String(reason));
});

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
