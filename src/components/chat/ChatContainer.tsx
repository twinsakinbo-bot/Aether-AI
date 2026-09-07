'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Sidebar, ConversationSummary } from '../sidebar/Sidebar';
import { HomeScreen } from './HomeScreen';
import { MessageList, MessageItem } from './MessageList';
import { MessageComposer } from '../composer/MessageComposer';
import { DiagnosticsModal } from '../diagnostics/DiagnosticsModal';
import { PersonaSelector, PERSONAS, Persona } from './PersonaSelector';
import { ExportChatModal } from './ExportChatModal';
import { AuthModal } from '../auth/AuthModal';
import { CanvasViewer } from '../canvas/CanvasViewer';
import { VoiceModeModal } from '../voice/VoiceModeModal';
import { ThemeProvider } from '../theme/ThemeProvider';
import { ExtractedFileAttachment } from '@/lib/utils/file-parser';
import { getUserProfile, saveUserProfile, UserProfile } from '@/lib/auth/user-context';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase/client';
import { Tooltip } from '../ui/Tooltip';
import { Share2, PanelLeft } from 'lucide-react';

export function ChatContent() {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [input, setInput] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isDiagnosticsOpen, setIsDiagnosticsOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isVoiceModeOpen, setIsVoiceModeOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'work'>('chat');

  // Canvas Split-Screen state
  const [canvasState, setCanvasState] = useState<{
    isOpen: boolean;
    title: string;
    language: string;
    code: string;
  }>({
    isOpen: false,
    title: '',
    language: 'typescript',
    code: '',
  });

  const [userProfile, setUserProfile] = useState<UserProfile>({
    name: 'T.boy',
    role: 'Developer',
    isGuest: true,
  });
  const [selectedPersona, setSelectedPersona] = useState<Persona>(PERSONAS[0]);

  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setUserProfile(getUserProfile());

    if (isSupabaseConfigured) {
      const client = getSupabase();
      if (client) {
        client.auth.getSession().then(({ data: { session } }) => {
          if (session?.user) {
            const prof: UserProfile = {
              id: session.user.id,
              name:
                session.user.user_metadata?.full_name ||
                session.user.email?.split('@')[0] ||
                'Aether User',
              email: session.user.email,
              avatarUrl: session.user.user_metadata?.avatar_url,
              role: 'Developer',
              isGuest: false,
            };
            setUserProfile(prof);
            saveUserProfile(prof);
          }
        });

        const { data: authListener } = client.auth.onAuthStateChange((event, session) => {
          if (session?.user) {
            const prof: UserProfile = {
              id: session.user.id,
              name:
                session.user.user_metadata?.full_name ||
                session.user.email?.split('@')[0] ||
                'Aether User',
              email: session.user.email,
              avatarUrl: session.user.user_metadata?.avatar_url,
              role: 'Developer',
              isGuest: false,
            };
            setUserProfile(prof);
            saveUserProfile(prof);
          } else if (event === 'SIGNED_OUT') {
            const guestProf: UserProfile = {
              name: 'Guest',
              role: 'Explorer',
              isGuest: true,
            };
            setUserProfile(guestProf);
            saveUserProfile(guestProf);
          }
        });

        return () => {
          authListener?.subscription?.unsubscribe();
        };
      }
    }
  }, []);

  const fetchConversations = useCallback(async (query?: string) => {
    try {
      const url = query ? `/api/conversations?q=${encodeURIComponent(query)}` : '/api/conversations';
      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        setConversations(json.conversations || []);
      }
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    fetchConversations(searchQuery);
  }, [searchQuery, fetchConversations]);

  const loadConversation = async (id: string) => {
    try {
      const res = await fetch(`/api/conversations/${id}`);
      if (res.ok) {
        const json = await res.json();
        setActiveId(id);
        const fetchedMsgs = (json.conversation.messages || []).map(
          (m: { id: string; role: string; content: string; metadata?: string }) => ({
            id: m.id,
            role: m.role as MessageItem['role'],
            content: m.content,
            metadata: m.metadata ? JSON.parse(m.metadata) : undefined,
          })
        );
        setMessages(fetchedMsgs);
      }
    } catch {
      // Ignore
    }
  };

  const handleNewChat = () => {
    setActiveId(null);
    setMessages([]);
    setInput('');
    setCanvasState((prev) => ({ ...prev, isOpen: false }));
  };

  const handleDeleteConversation = async (id: string) => {
    try {
      await fetch(`/api/conversations/${id}`, { method: 'DELETE' });
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeId === id) {
        handleNewChat();
      }
    } catch {
      // Ignore
    }
  };

  const handleTogglePinConversation = async (id: string, currentPinned: boolean) => {
    try {
      const newPinned = !currentPinned;
      await fetch(`/api/conversations/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pinned: newPinned }),
      });
      fetchConversations(searchQuery);
    } catch {
      // Ignore
    }
  };

  const handleRenameConversation = async (id: string, newTitle: string) => {
    try {
      await fetch(`/api/conversations/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: newTitle }),
      });
      fetchConversations(searchQuery);
    } catch {
      // Ignore
    }
  };

  const handleSend = async (
    userContent: string,
    attachments?: ExtractedFileAttachment[],
    customMessagesHistory?: MessageItem[]
  ): Promise<string | void> => {
    if ((!userContent.trim() && (!attachments || attachments.length === 0)) || isGenerating) return;

    setInput('');
    setIsGenerating(true);

    const baseHistory = customMessagesHistory || messages;
    let displayContent = userContent;
    if (attachments && attachments.length > 0) {
      displayContent += `\n\n📁 Attached: ${attachments.map((a) => a.name).join(', ')}`;
    }

    const userMsg: MessageItem = { role: 'user', content: displayContent };
    const updatedMessages = [...baseHistory, userMsg];
    setMessages(updatedMessages);

    const assistantIndex = updatedMessages.length;
    const initialAssistantMsg: MessageItem = {
      role: 'assistant',
      content: '',
      metadata: { provider: 'Aether Router' },
    };
    setMessages([...updatedMessages, initialAssistantMsg]);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    // Prompt customization based on active tab (Chat vs Work)
    const effectiveSystemPrompt =
      activeTab === 'work'
        ? `${selectedPersona.systemPrompt}\n\n[WORK MODE ACTIVE]: Prioritize production code, architectural rigor, and actionable specifications.`
        : selectedPersona.systemPrompt;

    let fullGeneratedResponse = '';

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId: activeId || undefined,
          systemPrompt: effectiveSystemPrompt,
          messages: updatedMessages.map((m) => ({ role: m.role, content: m.content })),
          attachments,
          userProfile: {
            userName: userProfile.name,
            userRole: userProfile.role,
            customInstructions: userProfile.customInstructions,
          },
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errorText = await res.text();
        let errorMessage = 'Failed to stream response';
        try {
          const errJson = JSON.parse(errorText);
          if (errJson.error) errorMessage = errJson.error;
        } catch {
          // Fallback
        }
        throw new Error(errorMessage);
      }

      if (!res.body) throw new Error('Response body is null');

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let currentContent = '';
      let usedProvider = 'groq';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data: ')) continue;

          const dataStr = trimmed.slice(6).trim();
          try {
            const data = JSON.parse(dataStr);

            if (data.type === 'meta' && data.conversationId) {
              if (!activeId) {
                setActiveId(data.conversationId);
                fetchConversations();
              }
            } else if (data.type === 'text' && data.content) {
              currentContent += data.content;
              fullGeneratedResponse += data.content;
              if (data.provider) usedProvider = data.provider;

              setMessages((prev) => {
                const next = [...prev];
                next[assistantIndex] = {
                  role: 'assistant',
                  content: currentContent,
                  metadata: { provider: usedProvider },
                };
                return next;
              });
            } else if (data.type === 'error') {
              setMessages((prev) => {
                const next = [...prev];
                next[assistantIndex] = {
                  role: 'assistant',
                  content: data.error || 'Response streaming interrupted.',
                  metadata: { provider: usedProvider, error: true },
                };
                return next;
              });
            }
          } catch {
            // Ignore malformed JSON chunks
          }
        }
      }

      return fullGeneratedResponse;
    } catch (err: unknown) {
      const error = err as Error;
      if (error.name !== 'AbortError') {
        setMessages((prev) => {
          const next = [...prev];
          next[assistantIndex] = {
            role: 'assistant',
            content: error.message || 'Aether is temporarily unavailable. Please try again in a moment.',
            metadata: { error: true },
          };
          return next;
        });
      }
    } finally {
      setIsGenerating(false);
      abortControllerRef.current = null;
      fetchConversations();
    }
  };

  const handleStop = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      setIsGenerating(false);
    }
  };

  const handleRegenerate = () => {
    if (messages.length < 2) return;
    const lastUserIdx = [...messages].reverse().findIndex((m) => m.role === 'user');
    if (lastUserIdx === -1) return;

    const actualIdx = messages.length - 1 - lastUserIdx;
    const lastUserMsg = messages[actualIdx];
    const previousHistory = messages.slice(0, actualIdx);

    handleSend(lastUserMsg.content, undefined, previousHistory);
  };

  const handleEditPrompt = (newPrompt: string) => {
    const lastUserIdx = [...messages].reverse().findIndex((m) => m.role === 'user');
    if (lastUserIdx === -1) return;

    const actualIdx = messages.length - 1 - lastUserIdx;
    const previousHistory = messages.slice(0, actualIdx);

    handleSend(newPrompt, undefined, previousHistory);
  };

  const handleOpenCanvas = (code: string, language: string) => {
    setCanvasState({
      isOpen: true,
      title: `${language.toUpperCase()} Code Artifact`,
      language: language || 'typescript',
      code,
    });
  };

  const activeTitle = activeId
    ? conversations.find((c) => c.id === activeId)?.title || 'Aether AI'
    : 'Aether AI';

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-white dark:bg-[#212121] text-slate-900 dark:text-[#ececec]">
      {/* Sidebar Component */}
      <Sidebar
        conversations={conversations}
        activeId={activeId}
        userProfile={userProfile}
        onSelectConversation={loadConversation}
        onNewChat={handleNewChat}
        onDeleteConversation={handleDeleteConversation}
        onTogglePinConversation={handleTogglePinConversation}
        onRenameConversation={handleRenameConversation}
        onOpenDiagnostics={() => setIsDiagnosticsOpen(true)}
        onOpenAuthModal={() => setIsAuthOpen(true)}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        isOpen={isSidebarOpen}
        setIsOpen={setIsSidebarOpen}
      />

      {/* Main Container + Canvas Split Screen */}
      <div className="flex-1 flex min-w-0 h-full overflow-hidden relative">
        {/* Chat Main Canvas */}
        <div className="flex-1 flex flex-col h-full min-w-0 bg-white dark:bg-[#212121] relative">
          {/* Top Bar */}
          <header className="h-12 border-b border-transparent px-4 flex items-center justify-between shrink-0 select-none z-10">
            <div className="flex items-center gap-2">
              {!isSidebarOpen && (
                <Tooltip content="Open sidebar" side="bottom">
                  <button
                    onClick={() => setIsSidebarOpen(true)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-[#b4b4b4] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
                  >
                    <PanelLeft className="w-5 h-5" />
                  </button>
                </Tooltip>
              )}

              <PersonaSelector
                selectedPersona={selectedPersona}
                onSelectPersona={setSelectedPersona}
              />
            </div>

            {/* Top Center Pill Switcher [ Chat ] [ + Work ] */}
            <div className="flex items-center p-0.5 rounded-full bg-slate-100 dark:bg-[#171717] border border-slate-200 dark:border-white/5 text-xs font-medium">
              <Tooltip content="General conversational assistant" side="bottom">
                <button
                  onClick={() => setActiveTab('chat')}
                  className={`px-3.5 py-1 rounded-full transition-all ${
                    activeTab === 'chat'
                      ? 'bg-white dark:bg-[#2f2f2f] text-slate-900 dark:text-[#ececec] shadow-sm'
                      : 'text-slate-500 dark:text-[#8e8e8e] hover:text-slate-800 dark:hover:text-[#ececec]'
                  }`}
                >
                  Chat
                </button>
              </Tooltip>
              <Tooltip content="Coding, architecture & debug mode" side="bottom">
                <button
                  onClick={() => setActiveTab('work')}
                  className={`px-3.5 py-1 rounded-full transition-all ${
                    activeTab === 'work'
                      ? 'bg-white dark:bg-[#2f2f2f] text-slate-900 dark:text-[#ececec] shadow-sm'
                      : 'text-slate-500 dark:text-[#8e8e8e] hover:text-slate-800 dark:hover:text-[#ececec]'
                  }`}
                >
                  + Work
                </button>
              </Tooltip>
            </div>

            <div className="flex items-center gap-1.5">
              {messages.length > 0 && (
                <Tooltip content="Share & export chat" side="bottom">
                  <button
                    onClick={() => setIsExportOpen(true)}
                    className="p-1.5 rounded-lg text-slate-500 dark:text-[#b4b4b4] hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
                  >
                    <Share2 className="w-4 h-4" />
                  </button>
                </Tooltip>
              )}
            </div>
          </header>

          {/* Content Body */}
          <div className="flex-1 overflow-y-auto">
            {messages.length === 0 ? (
              <HomeScreen
                input={input}
                setInput={setInput}
                onSend={(prompt: string, attachments?: ExtractedFileAttachment[]) =>
                  handleSend(prompt, attachments)
                }
                onStop={handleStop}
                isGenerating={isGenerating}
                userName={userProfile.name}
                onOpenVoiceMode={() => setIsVoiceModeOpen(true)}
              />
            ) : (
              <MessageList
                messages={messages}
                isGenerating={isGenerating}
                onRegenerate={handleRegenerate}
                onEditPrompt={handleEditPrompt}
                onOpenCanvas={handleOpenCanvas}
              />
            )}
          </div>

          {/* Bottom Composer only when messages exist */}
          {messages.length > 0 && (
            <MessageComposer
              input={input}
              setInput={setInput}
              onSend={(text, attachments) => handleSend(text, attachments)}
              onStop={handleStop}
              isGenerating={isGenerating}
              onOpenVoiceMode={() => setIsVoiceModeOpen(true)}
            />
          )}
        </div>

        {/* Canvas Split-Screen Side-Panel */}
        <CanvasViewer
          isOpen={canvasState.isOpen}
          onClose={() => setCanvasState((prev) => ({ ...prev, isOpen: false }))}
          title={canvasState.title}
          language={canvasState.language}
          code={canvasState.code}
          onCodeChange={(updated) => setCanvasState((prev) => ({ ...prev, code: updated }))}
        />
      </div>

      {/* Diagnostics Modal */}
      <DiagnosticsModal
        isOpen={isDiagnosticsOpen}
        onClose={() => setIsDiagnosticsOpen(false)}
      />

      {/* Export Chat Modal */}
      <ExportChatModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        title={activeTitle}
        messages={messages}
      />

      {/* Auth & Personalization Modal */}
      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        onProfileUpdated={(updated) => setUserProfile(updated)}
      />

      {/* Voice Mode Fullscreen Overlay */}
      <VoiceModeModal
        isOpen={isVoiceModeOpen}
        onClose={() => setIsVoiceModeOpen(false)}
        onSendMessage={(text) => handleSend(text)}
      />
    </div>
  );
}

export function ChatContainer() {
  return (
    <ThemeProvider>
      <ChatContent />
    </ThemeProvider>
  );
}
