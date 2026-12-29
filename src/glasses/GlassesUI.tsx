import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  AudioInputSource, waitForEvenAppBridge, type EvenAppBridge,
  type EvenHubEvent,
} from '@evenrealities/even_hub_sdk';
import { BeeperClient, type BeeperAccount, type BeeperChat, formatMessageText } from '../services/beeperClient';
import { rewriteTranscript } from '../services/ai';
import type { RewriteApiConfig } from '../services';
import type { SpeechApiConfig } from '../services';
import { appStore } from '../state/appStore';
import { assertPageContract, clampPageToCanvas } from './layout';
import { RenderQueue } from './renderQueue';
import { renderGlassesPage } from './pageRenderer';
import { reduceGlassesEvent, type NavigationIntent } from './events';
import { buildNetworkListRenderPlan } from './pages/NetworkListPage';
import { buildChatListRenderPlan } from './pages/ChatListPage';
import { buildErrorPage } from './pages/ErrorPage';
import { buildLoadingPage } from './pages/LoadingPage';
import { clampCursor } from './textList';
import type { PageContract } from './pageContract';
import { buildConversationRenderPlan } from './pages/ConversationPage';
import { buildFocusedMessagePage } from './pages/FocusedMessagePage';
import { buildMessageActionCardPage, messageActionAt } from './pages/MessageActionCardPage';
import { buildAudioPlayerPage, buildMediaInfoPage, type AudioState } from './pages/MediaViewerPage';
import { mediaFor } from '../domain/media';
import { networkDisplayName } from './networkVisuals';
import { resolveBeeperAssetUrl } from './messageMedia';
import { beeperFetch } from '../services/beeperTransport';
import { loadVoice, seekVoice, toggleVoice, unloadVoice, voiceBlocked, voiceDur, voicePlaying, voicePos, voiceReady } from './voicePreview';
import { imageJobSignature, runImageJobs } from './imageJobs';
import { clockText, COMPOSER_IDLE } from './chrome';
import { buildVoiceDialogPage, VOICE_CHOICES } from './pages/VoiceDialogPage';
import { buildVoiceStatusPage } from './pages/VoiceStatusPage';
import { buildRewritingPage } from './pages/RewritingPage';
import { buildTranscriptReviewPage, reviewActionAt } from './pages/TranscriptReviewPage';
import { VoiceSessionController, type VoiceSnapshot } from '../services/audio/VoiceSessionController';
import { pcmToOggOpusBlob, blobToBase64 } from './voiceRecord';
import { transcribePCM } from '../services/speech';
import { MENU_CANCEL, MENU_RECORD_AGAIN, MENU_REWRITE, MENU_SEND_AUDIO, MENU_SEND_TEXT, MENU_TRANSCRIBE } from './menus';

type FocusStage = 'card' | 'image' | 'audio' | 'info' | null;

interface GlassesUIProps {
  beeperConfig: { baseUrl: string; token: string } | null;
  speechConfig?: SpeechApiConfig | null;
  rewriteConfig?: RewriteApiConfig | null;
  accounts?: BeeperAccount[];
  /** The glasses show a loader until the phase is ready. `offline` is a short reason new messages can't arrive, shown in the typebox while it lasts. */
  connection?: { phase: 'setup' | 'connecting' | 'waiting' | 'ready' | 'error'; message?: string; offline?: string };
}

const LEVEL_GLYPHS = '▁▂▃▄▅▆▇█';
/** The last dozen microphone levels as block glyphs for the typebox. */
function levelBars(levels: number[]): string {
  const recent = levels.slice(-12);
  while (recent.length < 12) recent.unshift(0);
  return recent.map(level => LEVEL_GLYPHS[Math.max(0, Math.min(7, level))]).join('');
}

export function gcFocusCompose(): void {
  document.getElementById('message-composer')?.focus();
}

export function GlassesUI({ beeperConfig, speechConfig, rewriteConfig, accounts: providedAccounts = [], connection }: GlassesUIProps) {
  const state = useSyncExternalStore(appStore.subscribe, appStore.getState, appStore.getState);
  const accounts = providedAccounts;
  const accountsRef = useRef<BeeperAccount[]>([]);
  const voiceRef = useRef<VoiceSessionController | null>(null);
  const [voiceView, setVoiceView] = useState<'dialog' | 'status' | 'review' | null>(null);
  const voiceViewRef = useRef<typeof voiceView>(null);
  const voiceSnapshotRef = useRef<VoiceSnapshot>({ state: 'idle', pcmBytes: 0, waveform: '', transcript: '', levels: [] });
  const [voiceSnapshot, setVoiceSnapshot] = useState<VoiceSnapshot>(voiceSnapshotRef.current);
  const [loadingFrame, setLoadingFrame] = useState(0);
  const clientRef = useRef<BeeperClient | null>(null);
  const speechConfigRef = useRef<SpeechApiConfig | null | undefined>(null);
  const rewriteConfigRef = useRef<RewriteApiConfig | null | undefined>(rewriteConfig);
  const loadMessagesRef = useRef<(accountID: string, chatID: string) => Promise<void>>(async () => undefined);
  const [composer, setComposer] = useState(COMPOSER_IDLE);
  const [bridgeReady, setBridgeReady] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const historyLoadingRef = useRef(false);
  const [now, setNow] = useState(clockText());
  const lastVoiceRenderRef = useRef(0);
  const [messagePage, setMessagePage] = useState(0);
  const [transcriptPage, setTranscriptPage] = useState(0);
  const [reviewAction, setReviewActionState] = useState(0);
  const reviewActionRef = useRef(0);
  const setReviewAction = useCallback((index: number) => { reviewActionRef.current = index; setReviewActionState(index); }, []);
  const bridgeRef = useRef<EvenAppBridge | null>(null);
  const startedRef = useRef(false);
  const lastSignatureRef = useRef('');
  const lastPageRef = useRef<PageContract | undefined>(undefined);
  const lastImageSignatureRef = useRef('');
  const sentImagesRef = useRef(new Map<number, string>());
  const renderGenerationRef = useRef(0);
  const [selectedMessageID, setSelectedMessageID] = useState<string>();
  const selectedMessageRef = useRef<string | undefined>(undefined);
  const latestMessageRef = useRef<string | undefined>(undefined);
  const [focusedMessageID, setFocusedMessageID] = useState<string>();
  const focusedMessageRef = useRef<string | undefined>(undefined);
  const [focusPart, setFocusPart] = useState(0);
  const selectMessage = useCallback((id?: string) => { selectedMessageRef.current = id; setSelectedMessageID(id); }, []);
  const focusMessage = useCallback((id?: string) => { focusedMessageRef.current = id; setFocusedMessageID(id); setFocusPart(0); }, []);
  const [cursor, setCursorState] = useState(0);
  const cursorRef = useRef(0);
  // Update the ref synchronously: a tap can arrive before React re-renders after a swipe.
  const setCursor = useCallback((next: number | ((value: number) => number)) => {
    const value = typeof next === 'function' ? next(cursorRef.current) : next;
    cursorRef.current = value;
    setCursorState(value);
  }, []);
  const [focusStage, setFocusStage] = useState<FocusStage>(null);
  const focusStageRef = useRef<FocusStage>(null);
  const [audioState, setAudioState] = useState<AudioState>({ position: 0, playing: false, loading: false, blocked: false, failed: false });
  const [imageZoom, setImageZoom] = useState(1);
  const setStage = useCallback((stage: FocusStage) => {
    if (focusStageRef.current === 'audio' && stage !== 'audio') unloadVoice();
    focusStageRef.current = stage;
    setFocusStage(stage);
    setCursor(0);
    setImageZoom(1);
  }, [setCursor]);
  const closeMessageFocus = useCallback(() => {
    focusMessage(undefined);
    setStage(null);
  }, [focusMessage, setStage]);
  const queue = useMemo(() => new RenderQueue(), []);
  const client = useMemo(() => beeperConfig ? new BeeperClient(beeperConfig) : null, [beeperConfig]);
  const route = state.route;
  const beeperConfigRef = useRef(beeperConfig);
  beeperConfigRef.current = beeperConfig;

  accountsRef.current = accounts;
  useEffect(() => { clientRef.current = client; }, [client]);
  useEffect(() => { speechConfigRef.current = speechConfig; }, [speechConfig]);
  useEffect(() => {
    rewriteConfigRef.current = rewriteConfig;
  }, [rewriteConfig]);
  useEffect(() => { voiceViewRef.current = voiceView; setCursor(0); setReviewAction(0); }, [voiceView, setReviewAction]);
  useEffect(() => {
    const timer = setInterval(() => setNow(clockText()), 30_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (voiceSnapshot.state !== 'rewriting') return;
    const timer = setInterval(() => setLoadingFrame(frame => frame + 1), 500);
    return () => clearInterval(timer);
  }, [voiceSnapshot.state]);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    void waitForEvenAppBridge().then(bridge => {
      if (!active) return;
      bridgeRef.current = bridge;
      setBridgeReady(true);
      voiceRef.current = new VoiceSessionController({
        maxDurationMs: import.meta.env.DEV && import.meta.env.VITE_OMNICHAT_DEMO === '1' ? 2000 : 120_000,
        bridge: {
          audioControl: async isOpen => {
            console.log('[OmniChat] microphone control', isOpen ? 'open' : 'close');
            const result = await bridge.audioControl(isOpen, AudioInputSource.Glasses);
            console.log('[OmniChat] microphone result', isOpen ? 'open' : 'close', result);
            return result;
          },
        },
        uploadAudio: async pcm => {
          const destination = voiceRef.current?.getDestination();
          const currentClient = clientRef.current;
          if (!destination || !currentClient) throw new Error('Voice destination is no longer active');
          const ogg = await pcmToOggOpusBlob(pcm);
          const encoded = await blobToBase64(ogg);
          const uploaded = await currentClient.uploadAssetBase64(encoded, 'voice-message.ogg', 'audio/ogg; codecs=opus');
          const replyToMessageID = appStore.replyTargetFor(destination.accountID, destination.chatID)?.messageID;
          await currentClient.sendAttachment(destination.chatID, {
            uploadID: uploaded.uploadID,
            type: 'voice-note',
            mimeType: 'audio/ogg; codecs=opus',
            fileName: 'voice-message.ogg',
            duration: uploaded.duration ?? Math.round(pcm.byteLength / 32000),
          }, '', replyToMessageID);
          if (replyToMessageID && appStore.replyTargetFor(destination.accountID, destination.chatID)?.messageID === replyToMessageID) {
            appStore.clearReplyTarget(destination.accountID, destination.chatID);
          }
          await loadMessagesRef.current(destination.accountID, destination.chatID);
        },
        transcribe: async pcm => {
          const config = speechConfigRef.current;
          if (!config?.baseUrl) throw new Error('Speech provider is not configured');
          return transcribePCM(pcm, {
            provider: config.provider ?? 'custom',
            baseUrl: config.baseUrl,
            token: config.token,
            model: config.model,
            language: config.language ?? '',
          });
        },
        rewrite: async text => {
          const destination = voiceRef.current?.getDestination();
          const config = rewriteConfigRef.current;
          if (!destination || !config?.baseUrl) throw new Error('AI rewrite is not configured');
          const context = appStore.messagesFor(destination.accountID, destination.chatID).slice(-3).map(message => ({
            senderName: message.senderName || message.senderID,
            isSender: message.isSender,
            text: formatMessageText(message),
          }));
          return rewriteTranscript({ provider: config.provider ?? 'custom', baseUrl: config.baseUrl, token: config.token, model: config.model }, text, context);
        },
        sendText: async text => {
          const destination = voiceRef.current?.getDestination();
          const currentClient = clientRef.current;
          if (!destination || !currentClient) throw new Error('Voice destination is no longer active');
          const replyToMessageID = appStore.replyTargetFor(destination.accountID, destination.chatID)?.messageID;
          await currentClient.sendMessage(destination.chatID, { text, ...(replyToMessageID ? { replyToMessageID } : {}) });
          if (replyToMessageID && appStore.replyTargetFor(destination.accountID, destination.chatID)?.messageID === replyToMessageID) {
            appStore.clearReplyTarget(destination.accountID, destination.chatID);
          }
          await loadMessagesRef.current(destination.accountID, destination.chatID);
        },
        onChange: snapshot => {
          const previous = voiceSnapshotRef.current.state;
          voiceSnapshotRef.current = snapshot;
          if (previous !== snapshot.state) console.log('[OmniChat] voice state', snapshot.state);
          if (snapshot.state === 'recording') {
            if (previous !== 'recording') setComposer('Listening');
            const timestamp = Date.now();
            if (timestamp - lastVoiceRenderRef.current >= 1000) {
              lastVoiceRenderRef.current = timestamp;
              setVoiceSnapshot(snapshot);
            }
            return;
          }
          setVoiceSnapshot(snapshot);
          if (snapshot.state === 'recorded') { voiceViewRef.current = 'dialog'; setVoiceView('dialog'); }
          else if (snapshot.state === 'transcribing') { voiceViewRef.current = 'status'; setVoiceView('status'); }
          else if (snapshot.state === 'rewriting') { voiceViewRef.current = 'status'; setVoiceView('status'); }
          else if (snapshot.state === 'review') { voiceViewRef.current = 'review'; setVoiceView('review'); }
          else if (snapshot.state === 'error') {
            const view = snapshot.pcmBytes > 0 ? 'dialog' : 'status';
            voiceViewRef.current = view;
            setVoiceView(view);
          }
          else if (snapshot.state === 'idle') { voiceViewRef.current = null; setVoiceView(null); setComposer(COMPOSER_IDLE); }
        },
      });
      unsubscribe = bridge.onEvenHubEvent(event => { void handleEvent(event); });
      appStore.restore(appStore.getState().route);
    }).catch(() => undefined);
    return () => {
      active = false;
      unsubscribe?.();
      queue.invalidate();
      void voiceRef.current?.dispose();
      if (bridgeRef.current) void bridgeRef.current.audioControl(false, AudioInputSource.Glasses);
    };
  }, [queue]);

  useEffect(() => {
    if (client) appStore.setArchiveClient(client);
  }, [client]);

  useEffect(() => {
    if (focusStage !== 'audio') return;
    const timer = setInterval(() => refreshAudio(), 500);
    return () => clearInterval(timer);
  }, [focusStage]);

  const loadMessages = useCallback(async (accountID: string, chatID: string) => {
    if (!client) return;
    const scope = `messages:${accountID}:${chatID}`;
    const generation = appStore.beginRequest(scope);
    try {
      const result = await client.listMessages(chatID, { accountID });
      if (appStore.isLatestRequest(scope, generation)) appStore.setMessages(accountID, chatID, result.messages, { cursor: result.cursor, hasMore: result.hasMore });
    } catch {
      setComposer('Could not load messages');
    }
  }, [client]);

  const loadOlderMessages = useCallback(async () => {
    const current = appStore.getState().route;
    if (current.name !== 'conversation' || historyLoadingRef.current) return;
    const currentClient = clientRef.current;
    if (!currentClient) return;
    const history = appStore.historyFor(current.accountID, current.chatID);
    if (!history.hasMore) return;
    historyLoadingRef.current = true;
    setHistoryLoading(true);
    setComposer('Loading older messages...');
    const scope = `history:${current.accountID}:${current.chatID}`;
    const generation = appStore.beginRequest(scope);
    try {
      const result = await currentClient.listMessages(current.chatID, { accountID: current.accountID, cursor: history.cursor, direction: 'before' });
      if (appStore.isLatestRequest(scope, generation)) {
        appStore.prependMessages(current.accountID, current.chatID, result.messages, { cursor: result.cursor, hasMore: result.hasMore });
        console.log('[OmniChat] older messages loaded', result.messages.length);
      }
    } catch {
      if (appStore.isLatestRequest(scope, generation)) setComposer('Could not load older messages');
    } finally {
      historyLoadingRef.current = false;
      setHistoryLoading(false);
      setComposer(voiceSnapshotRef.current.state === 'recording' ? 'Listening' : COMPOSER_IDLE);
    }
  }, [client]);

  useEffect(() => { loadMessagesRef.current = loadMessages; }, [loadMessages]);

  useEffect(() => {
    if (route.name !== 'conversation' && voiceSnapshotRef.current.state !== 'idle') void voiceRef.current?.cancel();
    setCursor(0);
    selectMessage(undefined);
    closeMessageFocus();
    latestMessageRef.current = undefined;
    setMessagePage(0);
    setTranscriptPage(0);
  }, [route, selectMessage, closeMessageFocus]);

  useEffect(() => {
    if (route.name !== 'conversation') return;
    const messages = appStore.messagesFor(route.accountID, route.chatID);
    if (!messages.length) { selectMessage(undefined); focusMessage(undefined); latestMessageRef.current = undefined; return; }
    const newest = messages[messages.length - 1];
    const previousNewest = latestMessageRef.current;
    const followingLatest = !previousNewest || selectedMessageRef.current === previousNewest;
    if (followingLatest || !messages.some(message => message.id === selectedMessageRef.current)) selectMessage(newest.id);
    if (previousNewest && focusedMessageRef.current === previousNewest) focusMessage(newest.id);
    if (focusedMessageRef.current && !messages.some(message => message.id === focusedMessageRef.current)) closeMessageFocus();
    latestMessageRef.current = newest.id;
  }, [route, state.messages, selectMessage, focusMessage, closeMessageFocus]);

  const currentChats = useCallback((accountID: string, archived: boolean) => {
    return appStore.chatsFor(accountID, archived).filter(chat => chat.accountID === accountID && chat.isArchived === archived);
  }, []);

  const currentChat = useCallback((accountID: string, chatID: string): BeeperChat | undefined => {
    return [...currentChats(accountID, false), ...currentChats(accountID, true)].find(chat => chat.id === chatID);
  }, [currentChats]);

  const phase = connection?.phase ?? 'ready';
  const offline = connection?.offline;
  const [spinner, setSpinner] = useState(0);
  const connectingSinceRef = useRef(Date.now());
  useEffect(() => { if (phase === 'connecting') connectingSinceRef.current = Date.now(); }, [phase]);
  const settled = (scope: string) => ['ready', 'error'].includes(appStore.loadStateFor(scope) ?? '');
  // What the glasses are still waiting for, if anything; drives the loader.
  const waitingFor = route.name === 'networks'
    ? phase === 'connecting' ? 'accounts' : null
    : route.name === 'chats'
      ? !currentChats(route.accountID, route.archived).length && !settled(`chats:${route.accountID}`) ? 'chats' : null
      : !appStore.messagesFor(route.accountID, route.chatID).length && !settled(`messages:${route.accountID}:${route.chatID}`) ? 'messages' : null;
  useEffect(() => {
    if (!waitingFor) return;
    const timer = setInterval(() => setSpinner(frame => frame + 1), 350);
    return () => clearInterval(timer);
  }, [waitingFor]);

  function flashComposer(text: string): void {
    setComposer(text);
    setTimeout(() => setComposer(previous => previous === text ? COMPOSER_IDLE : previous), 3000);
  }

  /** Read the shared player into state; only real changes re-render. */
  function refreshAudio(failed?: boolean): void {
    setAudioState(previous => {
      const next: AudioState = {
        position: Math.floor(voicePos()), duration: voiceDur() || undefined, playing: voicePlaying(),
        loading: !voiceReady() && !(failed ?? previous.failed), blocked: voiceBlocked(), failed: failed ?? previous.failed,
      };
      return JSON.stringify(next) === JSON.stringify(previous) ? previous : next;
    });
  }

  async function startAudio(messageID: string, raw: string | undefined): Promise<void> {
    setAudioState({ position: 0, playing: false, loading: true, blocked: false, failed: false });
    const config = beeperConfigRef.current;
    if (!config || !raw) { refreshAudio(true); return; }
    const url = resolveBeeperAssetUrl(raw, config.baseUrl);
    const loaded = await loadVoice(url, messageID, address => beeperFetch(config, address), true);
    if (focusStageRef.current !== 'audio' || focusedMessageRef.current !== messageID) return;
    refreshAudio(!loaded);
  }

  /** "View message": open the viewer for the selected message and send the read receipt. */
  async function openViewer(accountID: string, chatID: string): Promise<void> {
    const messages = appStore.messagesFor(accountID, chatID);
    const target = messages.find(message => message.id === (focusedMessageRef.current ?? selectedMessageRef.current)) ?? messages[messages.length - 1];
    if (!target) return;
    const media = mediaFor(target);
    selectMessage(target.id);
    focusMessage(target.id);
    const stage: FocusStage = !media || ['image', 'gif', 'sticker'].includes(media.kind) ? 'image'
      : media.kind === 'voice' || media.kind === 'audio' ? 'audio' : 'info';
    setStage(stage);
    if (stage === 'audio') void startAudio(target.id, media?.attachment?.srcURL || media?.attachment?.url);
    const currentClient = clientRef.current;
    if (!currentClient) return;
    try { await currentClient.markRead(chatID, target.id); }
    catch { flashComposer("Couldn't mark as read"); }
  }

  async function handleIntent(intent: NavigationIntent): Promise<void> {
    const current = appStore.getState().route;
    switch (intent.type) {
      case 'selectAccount': {
        const account = accountsRef.current[intent.index];
        if (account) appStore.navigate({ type: 'selectAccount', accountID: account.accountID });
        break;
      }
      case 'openChat': {
        if (current.name !== 'chats') break;
        const chat = currentChats(current.accountID, current.archived)[intent.index];
        if (chat) appStore.navigate({ type: 'openChat', chatID: chat.id });
        break;
      }
      case 'changeApp':
        appStore.navigate({ type: 'changeApp' });
        break;
      case 'showArchived':
        appStore.navigate({ type: 'showArchived', archived: intent.archived });
        break;
      case 'archive':
        if (current.name === 'conversation') {
          const chat = currentChat(current.accountID, current.chatID);
          setComposer(intent.archived ? 'Archiving…' : 'Unarchiving…');
          try {
            await appStore.setArchiveState(current.accountID, current.chatID, intent.archived);
            appStore.navigate({ type: 'back', archived: chat?.isArchived });
          } catch {
            setComposer('Archive change failed');
          }
        }
        break;
      case 'toggleFocus':
        if (current.name === 'conversation' && !focusStageRef.current) {
          const messages = appStore.messagesFor(current.accountID, current.chatID);
          const selected = messages.find(message => message.id === selectedMessageRef.current) ?? messages[messages.length - 1];
          if (selected) { selectMessage(selected.id); focusMessage(selected.id); setStage('card'); }
        } else if (focusStageRef.current === 'card') closeMessageFocus();
        break;
      case 'closeFocus':
        closeMessageFocus();
        break;
      case 'viewMessage':
        if (current.name === 'conversation') await openViewer(current.accountID, current.chatID);
        break;
      case 'reply':
        if (current.name === 'conversation' && focusedMessageRef.current) {
          const message = appStore.messagesFor(current.accountID, current.chatID).find(item => item.id === focusedMessageRef.current);
          if (message) {
            appStore.setReplyTarget(current.accountID, current.chatID, message);
            setComposer(`Reply to ${message.senderName || 'message'} · Tap to record`);
            closeMessageFocus();
          }
        }
        break;
      case 'back':
        if (focusStageRef.current === 'image' || focusStageRef.current === 'audio' || focusStageRef.current === 'info') { closeMessageFocus(); break; }
        if (focusStageRef.current === 'card') { closeMessageFocus(); break; }
        if (current.name === 'conversation') {
          const chat = currentChat(current.accountID, current.chatID);
          appStore.navigate({ type: 'back', archived: chat?.isArchived });
        } else appStore.navigate({ type: 'changeApp' });
        break;
      case 'exit':
        await bridgeRef.current?.shutDownPageContainer(intent.mode);
        break;
      case 'toggleRecording':
        if (voiceSnapshotRef.current.state === 'recording') await voiceRef.current?.stop();
        else if (voiceSnapshotRef.current.state === 'idle' || voiceSnapshotRef.current.state === 'error') {
          if (current.name === 'conversation') await voiceRef.current?.start({ accountID: current.accountID, chatID: current.chatID });
        }
        break;
      case 'scroll': {
        const step = intent.direction === 'down' ? 1 : -1;
        if (voiceViewRef.current === 'dialog') {
          setCursor(value => clampCursor(value + step, VOICE_CHOICES.length));
          break;
        }
        if (!voiceViewRef.current && (current.name === 'networks' || current.name === 'chats')) {
          const count = current.name === 'networks' ? accountsRef.current.length : currentChats(current.accountID, current.archived).length;
          setCursor(value => clampCursor(value + step, count));
          break;
        }
        if (voiceViewRef.current === 'review') {
          setReviewAction(clampCursor(reviewActionRef.current + step, 5));
          break;
        }
        if (focusStageRef.current === 'card') {
          setCursor(value => clampCursor(value + step, 3));
          break;
        }
        if (focusStageRef.current === 'audio') {
          seekVoice(step * 10);
          break;
        }
        if (focusStageRef.current === 'info') break;
        const focusedMessage = current.name === 'conversation' && focusedMessageRef.current
          ? appStore.messagesFor(current.accountID, current.chatID).find(item => item.id === focusedMessageRef.current)
          : undefined;
        const focusedMedia = focusedMessage ? mediaFor(focusedMessage) : undefined;
        if (focusStageRef.current === 'image' && focusedMedia && ['image', 'gif', 'sticker'].includes(focusedMedia.kind)) {
          setImageZoom(zoom => Math.max(0.5, Math.min(3, zoom + (step > 0 ? 0.5 : -0.5))));
          break;
        }
        if (current.name === 'conversation') {
          const messages = appStore.messagesFor(current.accountID, current.chatID);
          if (!messages.length) break;
          const currentID = focusedMessageRef.current ?? selectedMessageRef.current;
          const foundIndex = messages.findIndex(message => message.id === currentID);
          const index = foundIndex >= 0 ? foundIndex : messages.length - 1;
          if (focusedMessageRef.current) {
            const chat = currentChat(current.accountID, current.chatID);
            const message = messages.find(item => item.id === focusedMessageRef.current);
            if (chat && message) {
              const total = buildFocusedMessagePage(chat, message, { part: focusPart }).page.pageCount ?? 1;
              const nextPart = focusPart + step;
              if (nextPart >= 0 && nextPart < total) { setFocusPart(nextPart); break; }
            }
          }
          if (index === 0 && step < 0 && appStore.historyFor(current.accountID, current.chatID).hasMore) {
            void loadOlderMessages();
            break;
          }
          const next = Math.max(0, Math.min(messages.length - 1, index + step));
          selectMessage(messages[next].id);
          if (focusedMessageRef.current) focusMessage(messages[next].id);
        }
        break;
      }
    }
  }

  async function handleEvent(event: EvenHubEvent): Promise<void> {
    const current = appStore.getState().route;
    if (event.audioEvent) {
      if (voiceSnapshotRef.current.state === 'recording' && voiceSnapshotRef.current.pcmBytes === 0) console.log('[OmniChat] voice pcm received');
      const pcm = event.audioEvent.audioPcm;
      // The simulator's null ALSA device is silent. Demo-only tone exercises
      // transcription and silence handling; production PCM is never altered.
      const demoTone = import.meta.env.DEV && import.meta.env.VITE_OMNICHAT_DEMO === '1';
      if (demoTone && pcm.length) {
        const tone = new Int16Array(Math.floor(pcm.byteLength / 2)).fill(1000);
        voiceRef.current?.addPCM(new Uint8Array(tone.buffer));
      } else {
        voiceRef.current?.addPCM(pcm);
      }
      return;
    }
    const systemType = event.sysEvent?.eventType;
    if (systemType === 4) setNow(clockText());
    if (systemType === 5 || systemType === 6 || systemType === 7) {
      if (voiceSnapshotRef.current.state !== 'idle') await voiceRef.current?.cancel();
    }
    const activeVoiceView = voiceViewRef.current;
    const menuID = event.menuItemClickEvent?.itemID;
    if (activeVoiceView) {
      if (menuID === MENU_CANCEL) { await voiceRef.current?.cancel(); return; }
      if (menuID === MENU_SEND_AUDIO) { await voiceRef.current?.choose('audio'); return; }
      if (menuID === MENU_TRANSCRIBE) { await voiceRef.current?.choose('transcribe'); return; }
      if (activeVoiceView === 'review' && menuID === MENU_SEND_TEXT) { await voiceRef.current?.choose('sendText'); return; }
      if (activeVoiceView === 'review' && menuID === MENU_RECORD_AGAIN) { await voiceRef.current?.choose('recordAgain'); return; }
      if (activeVoiceView === 'review' && menuID === MENU_REWRITE) { await voiceRef.current?.choose('rewrite'); return; }
      if (activeVoiceView === 'review' && event.sysEvent?.eventType === 9) {
        const total = Math.max(1, Math.ceil(voiceSnapshotRef.current.transcript.length / 850));
        if (total > 1) setTranscriptPage(page => (page + 1) % total);
        return;
      }
      if (activeVoiceView === 'review' && event.sysEvent && (event.sysEvent.eventType ?? 0) === 0) {
        await voiceRef.current?.choose(reviewActionAt(reviewActionRef.current, true));
        return;
      }
      if (event.listEvent && activeVoiceView === 'dialog') {
        const index = event.listEvent.currentSelectItemIndex ?? 0;
        await voiceRef.current?.choose(index === 0 ? 'audio' : index === 1 ? 'transcribe' : 'cancel');
        return;
      }
      const item = event.textEvent ?? event.sysEvent;
      if (item?.eventType === 3) { await voiceRef.current?.cancel(); return; }
      if (activeVoiceView === 'review' && item && (item.eventType === 1 || item.eventType === 2)) {
        await handleIntent({ type: 'scroll', direction: item.eventType === 2 ? 'down' : 'up' });
        return;
      }
      if (activeVoiceView === 'dialog' && item) {
        const type = item.eventType ?? 0;
        if (type === 1 || type === 2) { await handleIntent({ type: 'scroll', direction: type === 2 ? 'down' : 'up' }); return; }
        if (type === 0 && !event.textEvent) {
          const choice = VOICE_CHOICES[clampCursor(cursorRef.current, VOICE_CHOICES.length)];
          await voiceRef.current?.choose(choice === 'Send audio' ? 'audio' : choice === 'Transcribe' ? 'transcribe' : 'cancel');
        }
      }
      return;
    }
    if (focusStageRef.current === 'card' && event.sysEvent && (event.sysEvent.eventType ?? 0) === 0 && current.name === 'conversation') {
      const message = appStore.messagesFor(current.accountID, current.chatID).find(item => item.id === focusedMessageRef.current);
      if (message) {
        const action = messageActionAt(message, cursorRef.current);
        if (action === 'viewMessage') await handleIntent({ type: 'viewMessage' });
        else if (action === 'reply') await handleIntent({ type: 'reply' });
        else closeMessageFocus();
      }
      return;
    }
    const viewer = focusStageRef.current === 'image' || focusStageRef.current === 'audio' || focusStageRef.current === 'info';
    const tap = event.sysEvent ?? event.textEvent;
    if (viewer && tap?.eventType === 3) { closeMessageFocus(); return; }
    if (focusStageRef.current === 'audio' && tap && (tap.eventType ?? 0) === 0 && !event.listEvent) { toggleVoice(); refreshAudio(); return; }
    if (viewer && tap && (tap.eventType ?? 0) === 0) return;
    if (event.menuItemClickEvent) {
      const chat = current.name === 'conversation' ? currentChat(current.accountID, current.chatID) : undefined;
      const intent = reduceGlassesEvent({ kind: 'menu', itemID: event.menuItemClickEvent.itemID, archived: chat?.isArchived }, current);
      if (intent) await handleIntent(intent);
      return;
    }
    const list = event.listEvent;
    if (list) {
      const index = list.currentSelectItemIndex ?? 0;
      console.log('[OmniChat] list selection', current.name, index, accountsRef.current.length);
      const intent = reduceGlassesEvent({ kind: 'list', eventType: list.eventType, index }, current);
      if (intent) await handleIntent(intent);
      return;
    }
    const item = event.textEvent ?? event.sysEvent;
    if (!item) return;
    const intent = reduceGlassesEvent({ kind: event.textEvent ? 'text' : 'system', eventType: item.eventType, index: cursorRef.current }, current);
    if (intent) await handleIntent(intent);
  }

  useEffect(() => {
    if (!bridgeReady || !bridgeRef.current) return;
    const plan = voiceView === 'dialog'
      ? { page: buildVoiceDialogPage(voiceSnapshot.error, cursor), imageJobs: [] }
      : voiceView === 'status'
        ? { page: voiceSnapshot.state === 'rewriting' ? buildRewritingPage(loadingFrame) : buildVoiceStatusPage(voiceSnapshot.error || 'Transcribing your voice note…'), imageJobs: [] }
        : voiceView === 'review'
          ? { page: buildTranscriptReviewPage(voiceSnapshot.transcript, transcriptPage, reviewAction, true, voiceSnapshot.error), imageJobs: [] }
          : route.name === 'networks'
      ? phase === 'setup' ? buildLoadingPage('Set up OmniChat on your phone')
        : phase === 'waiting' ? buildLoadingPage('Waiting for your computer', undefined, 'Open OmniChat Bridge')
        : phase === 'error' ? buildLoadingPage("Can't reach Beeper", undefined, 'Check OmniChat on your phone')
        : waitingFor === 'accounts' ? buildLoadingPage(Date.now() - connectingSinceRef.current > 20_000 ? 'Still connecting...' : 'Connecting to Beeper', spinner)
        : accounts.length ? buildNetworkListRenderPlan(accounts, cursor, now)
        : buildLoadingPage('No accounts connected', undefined, 'Connect one in Beeper Desktop')
      : route.name === 'chats' && waitingFor === 'chats'
        ? buildLoadingPage(`Loading ${networkDisplayName(accounts.find(account => account.accountID === route.accountID) ?? { accountID: route.accountID, user: { id: '' } })} chats`, spinner)
      : route.name === 'chats'
        ? buildChatListRenderPlan(accounts.find(account => account.accountID === route.accountID) ?? {
          accountID: route.accountID, network: 'Account', user: { id: '' },
        }, currentChats(route.accountID, route.archived), route.archived, cursor, beeperConfig, now)
        : (() => {
            const chat = currentChat(route.accountID, route.chatID) ?? {
              id: route.chatID, accountID: route.accountID, title: 'Conversation', type: 'single' as const,
              participants: { items: [], hasMore: false, total: 0 }, lastActivity: '', unreadCount: 0,
              isArchived: false, isMuted: false, isPinned: false,
            };
            const messages = appStore.messagesFor(route.accountID, route.chatID);
            const focused = messages.find(message => message.id === focusedMessageID);
            const recording = voiceSnapshot.state === 'recording';
            const status = historyLoading ? 'Loading older messages...'
              : recording ? `Listening   ${voiceSnapshot.waveform.slice(0, 5) || '00:00'}   ${levelBars(voiceSnapshot.levels)}`
              : composer === COMPOSER_IDLE && offline ? offline : composer;
            const focusedMedia = focused ? mediaFor(focused) : undefined;
            const viewerStatus = composer !== COMPOSER_IDLE && !recording ? composer : offline;
            const account = accounts.find(item => item.accountID === route.accountID);
            return focused
              ? focusStage === 'card'
                ? { page: buildMessageActionCardPage(chat, focused, cursor, now), imageJobs: [] }
                : focusStage === 'audio' && focusedMedia
                  ? buildAudioPlayerPage(chat, focused, focusedMedia, audioState, { now, composer: viewerStatus })
                : focusStage === 'info' && focusedMedia
                  ? buildMediaInfoPage(chat, focused, focusedMedia, { now, composer: viewerStatus, beeperConfig, network: account ? networkDisplayName(account) : undefined })
                : buildFocusedMessagePage(chat, focused, { part: focusPart, composer: viewerStatus, beeperConfig, now, recording, zoom: imageZoom })
              : buildConversationRenderPlan(chat, messages, { composer: status, messagePage, selectedMessageID, now, recording, beeperConfig, hasOlder: appStore.historyFor(route.accountID, route.chatID).hasMore, loading: waitingFor === 'messages' ? spinner : undefined });
          })();
    const { page, imageJobs } = plan;
    const signature = JSON.stringify(page);
    const imageSignature = imageJobSignature(imageJobs);
    // Skip identical rebuilds: each one costs a BLE round-trip and a visible flicker.
    if (signature === lastSignatureRef.current && imageSignature === lastImageSignatureRef.current) return;
    const generation = ++renderGenerationRef.current;
    const renderName = voiceView === 'status'
      ? voiceSnapshot.state
      : voiceView ?? (focusStage === 'card' ? 'message-card' : focusStage ? `view-${focusStage}` : route.name);
    console.log('[OmniChat] render page', renderName, page.containerTotalNum);
    void queue.enqueue(async () => {
      const safePage = clampPageToCanvas(page);
      assertPageContract(safePage);
      const bridge = bridgeRef.current;
      if (!bridge) return;
      const rendered = await renderGlassesPage(bridge, startedRef.current, safePage, lastPageRef.current);
      console.log('[OmniChat] native render complete', renderName, rendered);
      if (rendered === 'created') startedRef.current = true;
      lastSignatureRef.current = signature;
      lastPageRef.current = safePage;
      let imagesCompleted = true;
      // A rebuild blanks every image container; an in-place update keeps them,
      // so only containers whose content changed are sent again.
      if (rendered !== 'upgraded') sentImagesRef.current.clear();
      const pending = imageJobs.filter(job => sentImagesRef.current.get(job.containerID) !== job.cacheKey);
      if (pending.length) {
        try {
          await runImageJobs(bridge, pending, () => renderGenerationRef.current === generation);
          if (renderGenerationRef.current === generation) for (const job of pending) sentImagesRef.current.set(job.containerID, job.cacheKey);
          console.log('[OmniChat] image jobs complete', pending.length);
        } catch (error) {
          imagesCompleted = false;
          sentImagesRef.current.clear();
          console.warn('[OmniChat] image jobs failed', error instanceof Error ? error.message : 'unknown');
        }
      }
      if (imagesCompleted && renderGenerationRef.current === generation) lastImageSignatureRef.current = imageSignature;
    }).catch(error => {
      const reason = error instanceof Error ? error.message : 'unknown';
      console.warn('[OmniChat] render failed', route.name, reason);
      lastSignatureRef.current = '';
      lastPageRef.current = undefined;
      lastImageSignatureRef.current = '';
      sentImagesRef.current.clear();
      // Never leave the glasses frozen on a stale page: show a minimal valid page.
      void queue.enqueue(async () => {
        const bridge = bridgeRef.current;
        if (!bridge) return;
        const rendered = await renderGlassesPage(bridge, startedRef.current, buildErrorPage(reason));
        if (rendered === 'created') startedRef.current = true;
      }).catch(() => undefined);
    });
  }, [accounts, composer, currentChat, currentChats, queue, route, state.chats, state.messages, voiceView, voiceSnapshot, messagePage, transcriptPage, bridgeReady, cursor, selectedMessageID, focusedMessageID, focusPart, beeperConfig, now, reviewAction, focusStage, imageZoom, historyLoading, loadingFrame, rewriteConfig, audioState, phase, offline, waitingFor, spinner, state.loads]);

  return null;
}

export default GlassesUI;
