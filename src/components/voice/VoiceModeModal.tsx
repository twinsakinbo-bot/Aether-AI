'use client';

import React, { useState, useEffect, useRef } from 'react';
import { X, Mic, MicOff, Volume2 } from 'lucide-react';
import { cleanTextForSpeech } from '@/lib/utils/speech-sanitizer';

interface VoiceModeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSendMessage: (text: string) => Promise<string | void>;
}

export function VoiceModeModal({ isOpen, onClose, onSendMessage }: VoiceModeModalProps) {
  const [status, setStatus] = useState<'idle' | 'listening' | 'thinking' | 'speaking'>('listening');
  const [transcript, setTranscript] = useState('');
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    if (!isOpen) {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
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
  }, [isOpen]);

  const startListening = () => {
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
      };

      recognition.onresult = (e: any) => {
        const text = Array.from(e.results)
          .map((res: any) => res[0].transcript)
          .join('');
        setTranscript(text);
      };

      recognition.onend = async () => {
        if (transcript.trim()) {
          setStatus('thinking');
          try {
            const aiResponse = await onSendMessage(transcript);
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
  };

  const speakResponse = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setStatus('listening');
      return;
    }

    setStatus('speaking');
    const clean = cleanTextForSpeech(text);
    const utterance = new SpeechSynthesisUtterance(clean);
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
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-between p-6 bg-black/90 backdrop-blur-xl text-white select-none animate-in fade-in duration-300">
      {/* Top Bar */}
      <div className="w-full max-w-lg flex items-center justify-between">
        <span className="text-xs font-mono uppercase tracking-widest text-slate-400">
          Aether Voice Mode
        </span>
        <button
          onClick={onClose}
          className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Animated Glowing Voice Orb */}
      <div className="flex flex-col items-center justify-center my-auto">
        <div className="relative flex items-center justify-center">
          {/* Animated Glow Rings */}
          <div
            className={`absolute w-52 h-52 rounded-full blur-3xl transition-all duration-700 ${
              status === 'listening'
                ? 'bg-blue-500/40 scale-125 animate-pulse'
                : status === 'speaking'
                ? 'bg-cyan-400/50 scale-150 animate-ping'
                : 'bg-indigo-500/30 scale-100'
            }`}
          />

          {/* Core Orb */}
          <div
            className={`relative w-36 h-36 rounded-full flex items-center justify-center shadow-2xl transition-all duration-500 ${
              status === 'listening'
                ? 'bg-gradient-to-tr from-blue-600 via-indigo-500 to-cyan-400 scale-105'
                : status === 'speaking'
                ? 'bg-gradient-to-tr from-cyan-400 via-blue-500 to-teal-300 scale-110'
                : 'bg-gradient-to-tr from-slate-700 to-slate-800'
            }`}
          >
            {status === 'speaking' ? (
              <Volume2 className="w-12 h-12 text-white animate-pulse" />
            ) : status === 'listening' ? (
              <Mic className="w-12 h-12 text-white animate-bounce" />
            ) : (
              <MicOff className="w-12 h-12 text-slate-400" />
            )}
          </div>
        </div>

        {/* Live Status Subtitle */}
        <div className="mt-8 text-center space-y-2">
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

      {/* Bottom Controls */}
      <div className="flex items-center gap-4">
        <button
          onClick={status === 'listening' ? () => recognitionRef.current?.stop() : startListening}
          className="p-4 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
          title={status === 'listening' ? 'Mute' : 'Unmute'}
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
