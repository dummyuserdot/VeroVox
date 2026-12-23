import { SPEECH_LANG_MAP } from '../data/languages';
import type { VoiceMode, VoiceOption } from '../types';

export function resolveEffectiveVoiceName(
  voiceMode: VoiceMode,
  preferredVoiceName: string,
  targetLanguageCode: string,
  languageVoices: Record<string, string>,
  availableVoices: VoiceOption[]
): { voiceName: string; usedFallback: boolean; label: string } {
  if (voiceMode === 'mirror') {
    return { voiceName: '', usedFallback: false, label: 'Mirror speaker voice' };
  }

  const langOverride = languageVoices[targetLanguageCode];
  if (voiceMode === 'preset') {
    const desired = langOverride || preferredVoiceName;
    if (!desired) return { voiceName: '', usedFallback: false, label: 'Mirror speaker voice' };
    const match = availableVoices.find((v) => v.id === desired);
    if (match) return { voiceName: match.id, usedFallback: false, label: match.display_name };
    // Keep ID if online list might still know it, flag fallback if unknown locally
    return { voiceName: desired, usedFallback: true, label: desired };
  }

  if (langOverride) {
    const match = availableVoices.find((v) => v.id === langOverride);
    if (match) return { voiceName: match.id, usedFallback: false, label: match.display_name };
  }

  if (voiceMode === 'male') {
    const match = availableVoices.find((v) => v.gender.toLowerCase() === 'male');
    if (match) return { voiceName: match.id, usedFallback: false, label: `${match.display_name} (Male)` };
    return { voiceName: '', usedFallback: true, label: 'Mirror speaker voice (fallback)' };
  }

  if (voiceMode === 'female') {
    const match = availableVoices.find((v) => v.gender.toLowerCase() === 'female');
    if (match) return { voiceName: match.id, usedFallback: false, label: `${match.display_name} (Female)` };
    return { voiceName: '', usedFallback: true, label: 'Mirror speaker voice (fallback)' };
  }

  // 'natural' mode picks the first balanced voice or mirrors speaker
  const natural =
    availableVoices.find((v) => /natural|warm|balanced|clear/i.test(v.description)) ??
    availableVoices[0];
  if (natural) return { voiceName: natural.id, usedFallback: false, label: natural.display_name };
  return { voiceName: '', usedFallback: true, label: 'Mirror speaker voice' };
}

export function previewSpeechVoice(
  text: string,
  languageCode: string,
  speed = 1,
  pitch = 1,
  volume = 1,
  preferredGender?: 'male' | 'female'
): { supported: boolean; usedFallback: boolean } {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return { supported: false, usedFallback: false };
  }
  window.speechSynthesis.cancel();
  const locale = SPEECH_LANG_MAP[languageCode] ?? languageCode;
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = locale;
  utter.rate = Math.max(0.5, Math.min(2, speed));
  utter.pitch = Math.max(0.5, Math.min(1.5, pitch));
  utter.volume = Math.max(0, Math.min(1, volume));

  const voices = window.speechSynthesis.getVoices();
  const matchingLang = voices.filter((v) =>
    v.lang.toLowerCase().startsWith(languageCode.toLowerCase())
  );

  let usedFallback = matchingLang.length === 0;
  if (matchingLang.length > 0 && preferredGender) {
    const genderHint =
      preferredGender === 'female'
        ? /female|zira|samantha|victoria|karen|tessa|fiona|amélie|anna|maria|helena|susan|aria|jenny/i
        : /male|david|mark|daniel|alex|thomas|jorge|lucas|paul|oliver|george|guy|richard/i;
    const match = matchingLang.find((v) => genderHint.test(v.name));
    if (match) {
      utter.voice = match;
    } else {
      utter.voice = matchingLang[0];
      usedFallback = true;
    }
  } else if (matchingLang.length > 0) {
    utter.voice = matchingLang[0];
  }

  window.speechSynthesis.speak(utter);
  return { supported: true, usedFallback };
}

export function getOfflineSpeechSupport(languageCode: string): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return false;
  return voices.some((v) => v.lang.toLowerCase().startsWith(languageCode.toLowerCase()));
}
