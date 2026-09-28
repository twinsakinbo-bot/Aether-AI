'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Sidebar, ConversationSummary } from '../sidebar/Sidebar';
import { HomeScreen } from './HomeScreen';
import { MessageList, MessageItem } from './MessageList';
import { MessageComposer } from '../composer/MessageComposer';
import { DiagnosticsModal } from '../diagnostics/DiagnosticsModal';
import { PersonaSelector, PERSONAS, Persona } from './PersonaSelector';
import { ModelSelector } from './ModelSelector';
import { ExportChatModal } from './ExportChatModal';
import { AuthModal } from '../auth/AuthModal';
import { CanvasViewer } from '../canvas/CanvasViewer';
import { VoiceModeModal } from '../voice/VoiceModeModal';

import { CommandPalette } from '../command/CommandPalette';
import { ExtractedFileAttachment } from '@/lib/utils/file-parser';
import { getUserProfile, saveUserProfile, UserProfile } from '@/lib/auth/user-context';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase/client';
import { Tooltip } from '../ui/Tooltip';
import { Share2, PanelLeft, Command, Settings } from 'lucide-react';
import Link from 'next/link';
import { getPreferredModelId } from '@/lib/ai/models';
import { getMemories } from '@/lib/memory/memory';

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
  const [isCommandOpen, setIsCommandOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'work'>('chat');
  const [usage, setUsage] = useState<{ tokens: number; latencyMs: number } | null>(null);
  const [toolActivity, setToolActivity] = useState<{ tool: string; status: 'running' | 'done' }[]>([]);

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
  const [selectedModel, setSelectedModel] = useState<string>(process.env.GATEWAY_MODEL || 'inclusionai/ling-3.0-flash-fin');

  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const preferred = getPreferredModelId();
    const persona = PERSONAS.find((p) => p.id === preferred);
    if (persona) setSelectedPersona(persona);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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
            fetch('/api/auth/sync', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: prof.id, email: prof.email, name: prof.name }),
            }).catch(() => {});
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
            fetch('/api/auth/sync', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: prof.id, email: prof.email, name: prof.name }),
            }).catch(() => {});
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

  /**
   * Builds auth headers for our own API routes.
   *
   * The server no longer accepts a `userId` in the request body — identity is
   * derived from this verified bearer token (or the signed guest cookie), so
   * a client cannot impersonate another user.
   */
  const authHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    try {
      const client = getSupabase();
      const session = client ? (await client.auth.getSession()).data.session : null;
      if (session?.access_token) {
        headers.Authorization = `Bearer ${session.access_token}`;
      }
    } catch {
      // Fall through: guests are identified by cookie.
    }
    return headers;
  }, []);

  const fetchConversations = useCallback(
    async (query?: string) => {
      try {
        // Identity now travels as a verified bearer token, not a userId the
        // server would have to trust. Guests rely on the signed httpOnly cookie.
        const client = getSupabase();
        const session = client ? (await client.auth.getSession()).data.session : null;
        const headers: Record<string, string> = {};
        if (session?.access_token) {
          headers.Authorization = `Bearer ${session.access_token}`;
        }

        const params = new URLSearchParams();
        if (query) params.set('q', query);
        const qs = params.toString();
        const url = qs ? `/api/conversations?${qs}` : '/api/conversations';
        const res = await fetch(url, { headers, credentials: 'include' });
        if (res.ok) {
          const json = await res.json();
          setConversations(json.conversations || []);
        }
      } catch {
        // Ignore
      }
    },
    []
  );

  useEffect(() => {
    fetchConversations(searchQuery);
  }, [searchQuery, fetchConversations]);

  const loadConversation = async (id: string) => {
    try {
      const res = await fetch(`/api/conversations/${id}`, {
        headers: await authHeaders(),
        credentials: 'include',
      });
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
      await fetch(`/api/conversations/${id}`, {
        method: 'DELETE',
        headers: await authHeaders(),
        credentials: 'include',
      });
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
        headers: await authHeaders(),
        credentials: 'include',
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
        headers: await authHeaders(),
        credentials: 'include',
        body: JSON.stringify({ title: newTitle }),
      });
      fetchConversations(searchQuery);
    } catch {
      // Ignore
    }
  };

  const handleMoveToFolder = async (id: string, folder: string | null) => {
    try {
      await fetch(`/api/conversations/${id}`, {
        method: 'PATCH',
        headers: await authHeaders(),
        credentials: 'include',
        body: JSON.stringify({ folder }),
      });
      fetchConversations(searchQuery);
    } catch {
      // Ignore
    }
  };

  const handleSend = async (
    userContent: string,
    attachments?: ExtractedFileAttachment[],
    customMessagesHistory?: MessageItem[],
    modelOverride?: string
  ): Promise<string | void> => {
    if ((!userContent.trim() && (!attachments || attachments.length === 0)) || isGenerating) return;

    setInput('');
    setIsGenerating(true);
    setUsage(null);
    setToolActivity([]);
    const requestStart = Date.now();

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
        headers: await authHeaders(),
        credentials: 'include',
        body: JSON.stringify({
          conversationId: activeId || undefined,
          systemPrompt: effectiveSystemPrompt,
          messages: updatedMessages.map((m) => ({ role: m.role, content: m.content })),
          attachments,
          model: modelOverride || selectedModel,
          // `userId` is intentionally NOT sent. The server derives identity
          // from the bearer token / signed guest cookie and would reject a
          // client-asserted user id anyway.
          memories: getMemories().map((m) => m.text),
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
        let errorCode: string | undefined;
        try {
          const errJson = JSON.parse(errorText);
          if (errJson.error) errorMessage = errJson.error;
          if (errJson.code) errorCode = errJson.code;
        } catch {
          // Fallback
        }
        if (errorCode === 'model_upgrade_required' && typeof window !== 'undefined') {
          window.location.href = '/pricing';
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
            } else if (data.type === 'tool' && data.tool) {
              setToolActivity((prev) => [...prev, { tool: data.tool, status: 'running' }]);
            } else if (data.type === 'tool_result' && data.tool) {
              setToolActivity((prev) =>
                prev.map((t) =>
                  t.tool === data.tool ? { ...t, status: 'done' as const } : t
                )
              );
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

      const approxTokens = Math.round(
        (updatedMessages.reduce((sum, m) => sum + m.content.length, 0) + currentContent.length) / 4
      );
      setUsage({ tokens: approxTokens, latencyMs: Date.now() - requestStart });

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

  const handleRegenerate = (modelOverride?: string) => {
    if (messages.length < 2) return;
    const lastUserIdx = [...messages].reverse().findIndex((m) => m.role === 'user');
    if (lastUserIdx === -1) return;

    const actualIdx = messages.length - 1 - lastUserIdx;
    const lastUserMsg = messages[actualIdx];
    const previousHistory = messages.slice(0, actualIdx);

    handleSend(lastUserMsg.content, undefined, previousHistory, modelOverride);
  };

  const handleRegenerateWithModel = (modelId: string) => {
    setSelectedModel(modelId);
    handleRegenerate(modelId);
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
    <div className="flex h-screen w-screen overflow-hidden bg-white dark:bg-[#0a0a0a] text-slate-900 dark:text-[#ededed]">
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
        onMoveToFolder={handleMoveToFolder}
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
        <div className="flex-1 flex flex-col h-full min-w-0 bg-white dark:bg-[#0a0a0a] relative">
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
              <div className="hidden sm:block h-4 w-px bg-slate-200 dark:bg-white/10 mx-1" />
              <ModelSelector
                selectedModel={selectedModel}
                onSelectModel={setSelectedModel}
                plan={userProfile.plan || 'free'}
                onUpgradeRequired={() => {
                  if (typeof window !== 'undefined') window.location.href = '/pricing';
                }}
              />
              {usage && (
                <span className="hidden lg:inline text-[11px] text-slate-400 dark:text-[#5a5a5a] tabular-nums">
                  {usage.tokens.toLocaleString()} tok · {(usage.latencyMs / 1000).toFixed(1)}s
                </span>
              )}
            </div>

            {/* Top Center Segmented Switcher */}
            <div className="flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#141414] border border-slate-200 dark:border-white/[0.07] text-xs font-medium">
              <Tooltip content="General conversational assistant" side="bottom">
                <button
                  onClick={() => setActiveTab('chat')}
                  className={`px-3 py-1 rounded-md transition-all ${
                    activeTab === 'chat'
                      ? 'bg-white dark:bg-[#242424] text-slate-900 dark:text-[#ededed] shadow-sm'
                      : 'text-slate-500 dark:text-[#8a8a8a] hover:text-slate-800 dark:hover:text-[#ededed]'
                  }`}
                >
                  Chat
                </button>
              </Tooltip>
              <Tooltip content="Coding, architecture & debug mode" side="bottom">
                <button
                  onClick={() => setActiveTab('work')}
                  className={`px-3 py-1 rounded-md transition-all ${
                    activeTab === 'work'
                      ? 'bg-white dark:bg-[#242424] text-slate-900 dark:text-[#ededed] shadow-sm'
                      : 'text-slate-500 dark:text-[#8a8a8a] hover:text-slate-800 dark:hover:text-[#ededed]'
                  }`}
                >
                  Work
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
          <div className={`flex-1 min-h-0 ${messages.length === 0 ? 'overflow-y-auto' : 'overflow-hidden'}`}>
            {messages.length === 0 ? (
              <HomeScreen
                input={input}
                setInput={setInput}
                onSend={(prompt: string, attachments?: ExtractedFileAttachment[]) =>
                  handleSend(prompt, attachments)
                }
                onStop={handleStop}
                isGenerating={isGenerating}
                userName={userProfile.name && userProfile.name !== 'T.boy' ? userProfile.name : undefined}
                onOpenVoiceMode={() => setIsVoiceModeOpen(true)}
              />
            ) : (
              <>
                {toolActivity.length > 0 && (
                  <div className="max-w-3xl mx-auto px-4 pt-4 flex flex-wrap gap-2">
                    {toolActivity.map((t, i) => (
                      <span
                        key={`${t.tool}-${i}`}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#141414] text-slate-600 dark:text-[#b4b4b4]"
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            t.status === 'running'
                              ? 'bg-amber-500 animate-pulse'
                              : 'bg-emerald-500'
                          }`}
                        />
                        {t.status === 'running' ? `Running ${t.tool}…` : `Used ${t.tool}`}
                      </span>
                    ))}
                  </div>
                )}
                <MessageList
                  messages={messages}
                  isGenerating={isGenerating}
                  onRegenerate={handleRegenerate}
                  onRegenerateWithModel={handleRegenerateWithModel}
                  onEditPrompt={handleEditPrompt}
                  onOpenCanvas={handleOpenCanvas}
                />
              </>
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
        conversationId={activeId}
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

      {/* Command Palette */}
      <CommandPalette
        isOpen={isCommandOpen}
        onClose={() => setIsCommandOpen(false)}
        conversations={conversations}
        onSelectConversation={loadConversation}
        onNewChat={handleNewChat}
        onOpenSettings={() => {
          window.location.href = '/settings';
        }}
        onOpenDiagnostics={() => setIsDiagnosticsOpen(true)}
        onOpenExport={() => setIsExportOpen(true)}
      />
    </div>
  );
}

export function ChatContainer() {
  return <ChatContent />;
}
