import { useCallback, useEffect, useRef, useState } from 'react';
import type { Language, VoiceEngineOption, VoiceNameOption } from '../types/agent.ts';

export type MicPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
}

interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to encode audio.'));
    reader.readAsDataURL(blob);
  });
}

export function useVoiceSystem(params: {
  language: Language;
  voiceEngine: VoiceEngineOption;
  voiceName: VoiceNameOption;
  voiceSpeed: number;
  isOnline: boolean;
  onTranscript: (text: string) => void;
}) {
  const { language, voiceEngine, voiceName, voiceSpeed, isOnline, onTranscript } = params;

  const [micPermission, setMicPermission] = useState<MicPermissionState>('prompt');
  const [isListening, setIsListening] = useState(false);
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicPermission('unsupported');
      return;
    }
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((status) => {
          const mapState = () => {
            if (status.state === 'granted' || status.state === 'denied' || status.state === 'prompt') {
              setMicPermission(status.state);
            }
          };
          mapState();
          status.onchange = mapState;
        })
        .catch(() => {
          setMicPermission('prompt');
        });
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current.src = '';
      activeAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMessageId(null);
  }, []);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsListening(false);
    setIsRecordingAudio(false);
  }, []);

  useEffect(() => {
    return () => {
      stopSpeaking();
      stopListening();
    };
  }, [stopSpeaking, stopListening]);

  const startRecordingFallback = useCallback(async () => {
    setVoiceError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMicPermission('unsupported');
      setVoiceError(
        language === 'bn'
          ? 'এই ব্রাউজারে মাইক্রোফোন ভয়েস রেকর্ডিং সমর্থিত নয়।'
          : 'Microphone audio recording is not supported in this browser.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setMicPermission('granted');
      audioChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setIsRecordingAudio(false);
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (blob.size < 400) return;
        if (!isOnline) {
          setVoiceError(
            language === 'bn'
              ? 'অডিও ট্রান্সক্রাইব করতে ইন্টারনেট সংযোগ প্রয়োজন।'
              : 'Internet connectivity is required to transcribe recorded audio.'
          );
          return;
        }
        setIsTranscribing(true);
        try {
          const audioBase64 = await blobToBase64(blob);
          const res = await fetch('/api/voice/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64,
              mimeType: blob.type || 'audio/webm',
              language,
            }),
          });
          const data = (await res.json()) as { text?: string; error?: string; errorBn?: string };
          if (!res.ok) {
            throw new Error(language === 'bn' ? data.errorBn || data.error : data.error);
          }
          if (data.text) {
            onTranscript(data.text);
          }
        } catch (err) {
          setVoiceError(err instanceof Error ? err.message : 'Audio transcription failed.');
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start();
      setIsRecordingAudio(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (msg.includes('denied') || msg.includes('notallowed')) {
        setMicPermission('denied');
        setVoiceError(
          language === 'bn'
            ? 'মাইক্রোফোন অনুমতি প্রত্যাখ্যাত হয়েছে। ব্রাউজার/অ্যান্ড্রয়েড সেটিংস থেকে মাইক্রোফোন অনুমতি চালু করুন।'
            : 'Microphone permission was denied. Enable microphone access in browser/Android settings.'
        );
      } else {
        setVoiceError(err instanceof Error ? err.message : 'Unable to access microphone.');
      }
    }
  }, [isOnline, language, onTranscript]);

  const toggleVoiceInput = useCallback(async () => {
    setVoiceError(null);
    if (isListening || isRecordingAudio) {
      stopListening();
      return;
    }

    const SpeechCtor = getSpeechRecognitionCtor();
    if (!SpeechCtor) {
      await startRecordingFallback();
      return;
    }

    try {
      // Request mic access explicitly first so Android/desktop permission prompt is deterministic
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
        setMicPermission('granted');
      }

      const recognition = new SpeechCtor();
      recognition.lang = language === 'bn' ? 'bn-BD' : 'en-US';
      recognition.continuous = false;
      recognition.interimResults = false;

      recognition.onresult = (event) => {
        const parts: string[] = [];
        for (let i = 0; i < event.results.length; i += 1) {
          const item = event.results[i];
          if (item && item[0]?.transcript) {
            parts.push(item[0].transcript);
          }
        }
        const combined = parts.join(' ').trim();
        if (combined) {
          onTranscript(combined);
        }
      };

      recognition.onerror = (ev) => {
        setIsListening(false);
        recognitionRef.current = null;
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          setMicPermission('denied');
          setVoiceError(
            language === 'bn'
              ? 'মাইক্রোফোন অনুমতি পাওয়া যায়নি। ব্রাউজার বা অ্যান্ড্রয়েড অ্যাপ পারমিশন পরীক্ষা করুন।'
              : 'Microphone permission denied. Check browser or Android app permissions.'
          );
        } else if (ev.error !== 'aborted' && ev.error !== 'no-speech') {
          setVoiceError(
            language === 'bn'
              ? `স্পিচ রিকগনিশন ত্রুটি (${ev.error})। অডিও রেকর্ড বাটন দিয়ে চেষ্টা করতে পারেন।`
              : `Speech recognition error (${ev.error}). You can try audio capture mode.`
          );
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      recognition.start();
      setIsListening(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (msg.includes('denied') || msg.includes('notallowed')) {
        setMicPermission('denied');
        setVoiceError(
          language === 'bn'
            ? 'মাইক্রোফোন অনুমতি প্রত্যাখ্যাত হয়েছে।'
            : 'Microphone permission was denied.'
        );
      } else {
        await startRecordingFallback();
      }
    }
  }, [isListening, isRecordingAudio, language, onTranscript, startRecordingFallback, stopListening]);

  const speakWithDevice = useCallback(
    (messageId: string, text: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setVoiceError(
          language === 'bn'
            ? 'এই ডিভাইসে অফলাইন স্পিচ সিন্থেসিস সমর্থিত নয়।'
            : 'Device speech synthesis is not supported in this browser.'
        );
        return;
      }
      window.speechSynthesis.cancel();
      const cleaned = text.replace(/```[\s\S]*?```/g, ' ').replace(/[*#`>_]/g, ' ').trim();
      const utterance = new SpeechSynthesisUtterance(cleaned.slice(0, 2500));
      const hasBengaliChars = /[\u0980-\u09FF]/.test(cleaned);
      const targetLang = hasBengaliChars ? 'bn-BD' : language === 'bn' ? 'bn-BD' : 'en-US';
      utterance.lang = targetLang;
      utterance.rate = voiceSpeed;

      const voices = window.speechSynthesis.getVoices();
      const matched =
        voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(targetLang.slice(0, 2)));
      if (matched) utterance.voice = matched;

      utterance.onend = () => setSpeakingMessageId(null);
      utterance.onerror = () => setSpeakingMessageId(null);
      setSpeakingMessageId(messageId);
      window.speechSynthesis.speak(utterance);
    },
    [language, voiceSpeed]
  );

  const speakText = useCallback(
    async (messageId: string, text: string) => {
      setVoiceError(null);
      if (speakingMessageId === messageId) {
        stopSpeaking();
        return;
      }
      stopSpeaking();

      const cleaned = text
        .replace(/```[\s\S]*?```/g, language === 'bn' ? ' কোড ব্লক। ' : ' code block. ')
        .replace(/[*#`>_[\]]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!cleaned) return;

      const effectiveEngine = !isOnline ? 'device' : voiceEngine;
      if (effectiveEngine === 'device') {
        speakWithDevice(messageId, cleaned);
        return;
      }

      setSpeakingMessageId(messageId);
      try {
        const hasBengaliChars = /[\u0980-\u09FF]/.test(cleaned);
        const res = await fetch('/api/voice/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: cleaned.slice(0, 1800),
            voiceName,
            language: hasBengaliChars ? 'bn' : language,
          }),
        });
        const data = (await res.json()) as {
          audioBase64?: string;
          mimeType?: string;
          error?: string;
          errorBn?: string;
        };
        if (!res.ok || !data.audioBase64) {
          throw new Error(
            (language === 'bn' ? data.errorBn || data.error : data.error) || 'TTS request failed'
          );
        }

        const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
        audio.playbackRate = voiceSpeed;
        activeAudioRef.current = audio;
        audio.onended = () => {
          activeAudioRef.current = null;
          setSpeakingMessageId(null);
        };
        audio.onerror = () => {
          activeAudioRef.current = null;
          setSpeakingMessageId(null);
        };
        await audio.play();
      } catch (err) {
        setSpeakingMessageId(null);
        const msg = err instanceof Error ? err.message : 'TTS failed';
        setVoiceError(msg);
        // Safe fallback to device speech if available
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          speakWithDevice(messageId, cleaned);
        }
      }
    },
    [isOnline, language, speakWithDevice, speakingMessageId, stopSpeaking, voiceEngine, voiceName, voiceSpeed]
  );

  return {
    micPermission,
    isListening,
    isRecordingAudio,
    isTranscribing,
    speakingMessageId,
    voiceError,
    clearVoiceError: () => setVoiceError(null),
    toggleVoiceInput,
    startRecordingFallback,
    stopListening,
    speakText,
    stopSpeaking,
  };
}
