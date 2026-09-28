'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { X, Mic, MicOff, Volume2, VolumeX } from 'lucide-react';
import { cleanTextForSpeech } from '@/lib/utils/speech-sanitizer';

interface VoiceModeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSendMessage: (text: string) => Promise<string | void>;
}

const PREFERRED_VOICES = [
  'Google US English',
  'Microsoft Aria Online (Natural)',
  'Microsoft Jenny Online (Natural)',
  'Samantha',
  'Google UK English Female',
];

export function VoiceModeModal({ isOpen, onClose, onSendMessage }: VoiceModeModalProps) {
  const [status, setStatus] = useState<'idle' | 'listening' | 'thinking' | 'speaking'>('listening');
  const [transcript, setTranscript] = useState('');
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null);
  const [muted, setMuted] = useState(false);

  const recognitionRef = useRef<any>(null);
  const transcriptRef = useRef('');

  useEffect(() => {
    transcriptRef.current = transcript;
  }, [transcript]);

  const pickVoice = useCallback(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return;
    const preferred = voices.find((v) =>
      PREFERRED_VOICES.some((name) => v.name.includes(name))
    );
    setVoice(preferred || voices.find((v) => v.lang.startsWith('en')) || voices[0]);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    pickVoice();
    window.speechSynthesis.onvoiceschanged = pickVoice;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, [pickVoice]);

  const startListening = useCallback(() => {
    if (typeof window === 'undefined') return;

    /* eslint-disable @typescript-eslint/no-explicit-any */
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      alert('Speech recognition is not supported in this browser.');
      onClose();
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onstart = () => {
        setStatus('listening');
        setTranscript('');
        transcriptRef.current = '';
      };

      recognition.onresult = (e: any) => {
        const text = Array.from(e.results)
          .map((res: any) => res[0].transcript)
          .join('');
        setTranscript(text);
        transcriptRef.current = text;
      };

      recognition.onend = async () => {
        const finalText = transcriptRef.current;
        if (finalText.trim()) {
          setStatus('thinking');
          try {
            const aiResponse = await onSendMessage(finalText);
            if (aiResponse) {
              speakResponse(aiResponse);
            } else {
              setStatus('listening');
            }
          } catch {
            setStatus('listening');
          }
        } else {
          setStatus('idle');
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setStatus('idle');
    }
  }, [onClose, onSendMessage]);

  const speakResponse = useCallback(
    (text: string) => {
      if (muted || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setStatus('listening');
        startListening();
        return;
      }

      setStatus('speaking');
      const clean = cleanTextForSpeech(text);
      const utterance = new SpeechSynthesisUtterance(clean);
      if (voice) utterance.voice = voice;
      utterance.rate = 1.0;
      utterance.pitch = 1.0;

      utterance.onend = () => {
        setStatus('listening');
        startListening();
      };
      utterance.onerror = () => {
        setStatus('listening');
        startListening();
      };

      window.speechSynthesis.speak(utterance);
    },
    [muted, voice, startListening]
  );

  useEffect(() => {
    if (!isOpen) {
      if (recognitionRef.current) recognitionRef.current.stop();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      return;
    }

    startListening();

    return () => {
      if (recognitionRef.current) recognitionRef.current.stop();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [isOpen, startListening]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-between p-6 bg-black/90 backdrop-blur-xl text-white select-none animate-in fade-in duration-300">
      <div className="w-full max-w-lg flex items-center justify-between">
        <span className="text-xs font-mono uppercase tracking-widest text-slate-400">
          Aether Voice Mode
        </span>
        <button
          onClick={onClose}
          aria-label="Close voice mode"
          className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex flex-col items-center justify-center my-auto">
        <div className="relative flex items-center justify-center">
          <div
            className={`absolute w-52 h-52 rounded-full blur-3xl transition-all duration-700 ${
              status === 'listening'
                ? 'bg-white/20 scale-125 animate-pulse'
                : status === 'speaking'
                ? 'bg-white/40 scale-150 animate-ping'
                : 'bg-slate-500/30 scale-100'
            }`}
          />

          <button
            onClick={status === 'listening' ? () => recognitionRef.current?.stop() : startListening}
            aria-label={status === 'listening' ? 'Stop listening' : 'Start listening'}
            className={`relative w-36 h-36 rounded-full flex items-center justify-center shadow-2xl transition-all duration-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white ${
              status === 'listening'
                ? 'bg-[#111111] dark:bg-[#ededed] scale-105'
                : status === 'speaking'
                ? 'bg-[#ededed] scale-110'
                : 'bg-slate-700'
            }`}
          >
            {status === 'speaking' ? (
              <Volume2 className="w-12 h-12 text-white animate-pulse" aria-hidden="true" />
            ) : status === 'listening' ? (
              <Mic className="w-12 h-12 text-white animate-bounce" aria-hidden="true" />
            ) : (
              <MicOff className="w-12 h-12 text-slate-400" aria-hidden="true" />
            )}
          </button>
        </div>

        <div className="mt-8 text-center space-y-2" aria-live="polite">
          <p className="text-lg font-medium text-slate-200 capitalize">
            {status === 'listening'
              ? 'Listening...'
              : status === 'thinking'
              ? 'Aether is thinking...'
              : status === 'speaking'
              ? 'Aether is speaking...'
              : 'Tap mic to speak'}
          </p>
          {transcript && (
            <p className="text-xs text-slate-400 max-w-sm mx-auto line-clamp-2 italic">
              &quot;{transcript}&quot;
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          onClick={() => {
            const next = !muted;
            setMuted(next);
            if (next && typeof window !== 'undefined' && 'speechSynthesis' in window) {
              window.speechSynthesis.cancel();
            }
          }}
          aria-label={muted ? 'Unmute voice' : 'Mute voice'}
          className="p-4 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
        >
          {muted ? <VolumeX className="w-6 h-6" /> : <Volume2 className="w-6 h-6" />}
        </button>

        <button
          onClick={status === 'listening' ? () => recognitionRef.current?.stop() : startListening}
          className="p-4 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
          aria-label={status === 'listening' ? 'Mute microphone' : 'Unmute microphone'}
        >
          {status === 'listening' ? <Mic className="w-6 h-6" /> : <MicOff className="w-6 h-6" />}
        </button>

        <button
          onClick={onClose}
          className="px-6 py-2.5 rounded-full bg-white/10 hover:bg-white/20 text-sm font-medium transition-colors"
        >
          End Voice
        </button>
      </div>
    </div>
  );
}