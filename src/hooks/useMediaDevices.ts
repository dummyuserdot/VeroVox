import { useCallback, useEffect, useState } from 'react';

export interface MediaDeviceLists {
  microphones: MediaDeviceInfo[];
  speakers: MediaDeviceInfo[];
  cameras: MediaDeviceInfo[];
  hasAudioInput: boolean;
  hasVideoInput: boolean;
  supportsSinkId: boolean;
  supported: boolean;
  refresh: () => Promise<void>;
}

export function useMediaDevices(): MediaDeviceLists {
  const [microphones, setMicrophones] = useState<MediaDeviceInfo[]>([]);
  const [speakers, setSpeakers] = useState<MediaDeviceInfo[]>([]);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const supported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && navigator.mediaDevices.enumerateDevices);
  const supportsSinkId =
    typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;

  const refresh = useCallback(async () => {
    if (!supported) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      setMicrophones(devices.filter((d) => d.kind === 'audioinput'));
      setSpeakers(devices.filter((d) => d.kind === 'audiooutput'));
      setCameras(devices.filter((d) => d.kind === 'videoinput'));
    } catch {
      // Browser may block enumeration until permission is granted
    }
  }, [supported]);

  useEffect(() => {
    void refresh();
    if (!supported) return;
    const handler = () => void refresh();
    navigator.mediaDevices.addEventListener?.('devicechange', handler);
    return () => {
      navigator.mediaDevices.removeEventListener?.('devicechange', handler);
    };
  }, [refresh, supported]);

  return {
    microphones,
    speakers,
    cameras,
    hasAudioInput: microphones.length > 0,
    hasVideoInput: cameras.length > 0,
    supportsSinkId,
    supported,
    refresh,
  };
}
