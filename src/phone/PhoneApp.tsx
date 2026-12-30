import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { appStore } from '../state/appStore';
import { loadPersistedRoute, savePersistedRoute } from '../state/persistence';
import { BeeperClient, type BeeperAccount, type BeeperChat, type BeeperConfig } from '../services/beeperClient';
import { getConfig, updateConfig, type SpeechApiConfig } from '../services';
import type { SpeechProviderId } from '../services/speech';
import { SetupScreen } from './screens/SetupScreen';
import { NetworksScreen } from './screens/NetworksScreen';
import { ChatListScreen } from './screens/ChatListScreen';
import { ConversationScreen } from './screens/ConversationScreen';
import { SpeechSettingsScreen } from './screens/SpeechSettingsScreen';
import { StatusView } from './components/StatusView';
import { SplashScreen } from './components/SplashScreen';
import { version as appVersion } from '../../app.json';
import { BottomNav } from './components/BottomNav';
import { connectionErrorMessage } from '../services/connection';
import { startBeeperPolling } from '../services/polling';
import type { RewriteApiConfig } from '../services';
import type { AISettings } from '../services/ai';
import { connectionStatus, type Connection } from './connectionStatus';

interface PhoneAppProps {
  isLoading: boolean;
  isAuthenticated: boolean;
  accounts: BeeperAccount[];
  chats: BeeperChat[];
  apiConfig: BeeperConfig | null;
  savedApiConfig?: { baseUrl: string; token: string } | null;
  speechConfig: SpeechApiConfig | null;
  rewriteConfig?: RewriteApiConfig | null;
  onSaveRewrite?(config: RewriteApiConfig): Promise<void>;
  onTestRewrite?(config: AISettings): Promise<number>;
  startupError?: string;
  connection?: Connection;
  /** Private builds: offer the direct server form on the setup screen. */
  directConnect?: boolean;
  onPair?(code: string): Promise<void>;
  onPairByCode?(code: string, signal: AbortSignal): Promise<void>;
  onDemo?(): Promise<void>;
  onConnect(baseUrl: string, token: string): Promise<boolean>;
  onLogout(): Promise<void>;
  onSaveSpeech(baseUrl: string, token: string, model: string, provider: SpeechProviderId, language: string): Promise<void>;
}

export function PhoneApp(props: PhoneAppProps) {
  const state = useSyncExternalStore(appStore.subscribe, appStore.getState, appStore.getState);
  const route = state.route;
  const [activeTab, setActiveTab] = useState<'networks' | 'settings'>('networks');
  const [loadError, setLoadError] = useState('');
  const client = useMemo(() => props.apiConfig ? new BeeperClient(props.apiConfig) : null, [props.apiConfig]);
  const splash = useSplash(props.isLoading);

  useEffect(() => {
    if (client) appStore.setArchiveClient(client);
  }, [client]);

  useEffect(() => {
    for (const account of props.accounts) {
      appStore.setChats(account.accountID, false, props.chats.filter(chat => chat.accountID === account.accountID && !chat.isArchived));
      appStore.setChats(account.accountID, true, props.chats.filter(chat => chat.accountID === account.accountID && chat.isArchived));
    }
  }, [props.accounts, props.chats]);

  const routeRestoredRef = useRef(false);
  useEffect(() => {
    if (!props.isAuthenticated) { routeRestoredRef.current = false; return; }
    if (!props.accounts.length || routeRestoredRef.current) return;
    if (import.meta.env.DEV && import.meta.env.VITE_OMNICHAT_DEMO === '1') return;
    routeRestoredRef.current = true;
    let cancelled = false;
    void loadPersistedRoute(async key => {
      const config = await getConfig();
      return key === 'omnichat-route' && config.route ? JSON.stringify(config.route) : '';
    }, new Set(props.accounts.map(account => account.accountID)))
      .then(route => { if (!cancelled) appStore.restore(route); });
    return () => { cancelled = true; };
  }, [props.isAuthenticated, props.accounts]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void savePersistedRoute(async (key, value) => {
        if (key !== 'omnichat-route') return;
        await updateConfig(config => { config.route = JSON.parse(value); });
      }, route).catch(() => undefined);
    }, 1500);
    return () => clearTimeout(timer);
  }, [route]);

  const loadAccount = useCallback(async (accountID: string) => {
    if (!client) return;
    const scope = `chats:${accountID}`;
    const generation = appStore.beginRequest(scope);
    setLoadError('');
    const publish = (chats: BeeperChat[]) => {
      if (!appStore.isLatestRequest(scope, generation)) return;
      appStore.setChats(accountID, false, chats.filter(chat => !chat.isArchived));
      appStore.setChats(accountID, true, chats.filter(chat => chat.isArchived));
    };
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const result = await client.listChatsUpTo(120, { accountIDs: [accountID] }, publish);
        publish(result.chats);
        appStore.finishRequest(scope, generation, true);
        return;
      } catch (error) { lastError = error; }
    }
    appStore.finishRequest(scope, generation, false);
    if (appStore.isLatestRequest(scope, generation)) {
      const network = props.accounts.find(account => account.accountID === accountID)?.network || 'this account';
      setLoadError(`Could not load ${network}: ${connectionErrorMessage(lastError)}`);
    }
  }, [client, props.accounts]);

  const loadMessages = useCallback(async (accountID: string, chatID: string) => {
    if (!client) return;
    const scope = `messages:${accountID}:${chatID}`;
    const generation = appStore.beginRequest(scope);
    try {
      const result = await client.listMessages(chatID, { accountID });
      if (appStore.isLatestRequest(scope, generation)) appStore.setMessages(accountID, chatID, result.messages, { cursor: result.cursor, hasMore: result.hasMore });
      appStore.finishRequest(scope, generation, true);
    } catch {
      appStore.finishRequest(scope, generation, false);
      if (appStore.isLatestRequest(scope, generation)) setLoadError('Could not load this conversation. Try reopening it.');
    }
  }, [client]);

  const loadOlderMessages = useCallback(async (accountID: string, chatID: string) => {
    if (!client) return;
    const history = appStore.historyFor(accountID, chatID);
    if (!history.hasMore) return;
    const scope = `history:${accountID}:${chatID}`;
    const generation = appStore.beginRequest(scope);
    try {
      const result = await client.listMessages(chatID, { accountID, cursor: history.cursor, direction: 'before' });
      if (appStore.isLatestRequest(scope, generation)) appStore.prependMessages(accountID, chatID, result.messages, { cursor: result.cursor, hasMore: result.hasMore });
      appStore.finishRequest(scope, generation, true);
    } catch {
      appStore.finishRequest(scope, generation, false);
    }
  }, [client]);

  useEffect(() => {
    if (route.name === 'chats') void loadAccount(route.accountID);
    if (route.name === 'conversation') void loadMessages(route.accountID, route.chatID);
  }, [route, loadAccount, loadMessages]);

  const live = props.connection?.mode === 'relay' && props.connection.live === true;
  useEffect(() => {
    if (!client || (import.meta.env.DEV && import.meta.env.VITE_OMNICHAT_DEMO === '1')) return;
    if (route.name !== 'conversation' && route.name !== 'chats') return;
    const conversation = route.name === 'conversation';
    const load = conversation
      ? () => loadMessages(route.accountID, route.chatID)
      : () => loadAccount(route.accountID);
    // With live events, the slow poll only catches an event Beeper didn't send.
    const interval = live ? (conversation ? 30_000 : 60_000) : (conversation ? 3000 : 15000);
    const polling = startBeeperPolling(load, interval, conversation ? 1000 : 5000);
    const stopEvents = client.onLiveEvent(event => {
      if (!(conversation ? event.chatID === route.chatID : chatBelongsTo(event.chatID, route.accountID))) return;
      if (conversation) {
        // Show what the event carries straight away; the reload then catches edits, deletions and receipts.
        const arrived = client.messagesFromEvent(event, route.accountID);
        if (arrived.length) appStore.setMessages(route.accountID, route.chatID, arrived);
      }
      polling.refresh();
    });
    return () => {
      polling.stop();
      stopEvents();
    };
  }, [client, route, live, loadAccount, loadMessages]);

  // One splash element in the same tree position in every branch, so it fades out instead of remounting.
  const overlay = splash.visible ? <SplashScreen leaving={!props.isLoading} /> : null;
  if (props.isLoading) return <>{null}{overlay}</>;
  const connection = props.connection ?? { mode: 'none' };
  if (!props.isAuthenticated) {
    // Paired, but the computer didn't answer when the app opened: no point asking to pair again.
    // A first pairing has no startup error, so it stays on the setup screen and shows its own error.
    if (connection.mode === 'relay' && connection.relay !== 'unpaired' && props.startupError) {
      return <><StatusView title="Waiting for your computer" message={props.startupError}
        action={{ label: 'Unpair this phone', onClick: () => { void props.onLogout(); } }} />{overlay}</>;
    }
    const direct = props.directConnect || props.savedApiConfig ? {
      initialConfig: props.savedApiConfig,
      onConnect: async (url: string, token: string) => {
        const connected = await props.onConnect(url, token);
        if (!connected) throw new Error('Could not connect. Check the URL, token, and network access.');
      },
    } : undefined;
    return <><SetupScreen initialError={props.startupError} direct={direct}
      onPair={props.onPair ?? (async () => undefined)} onPairByCode={props.onPairByCode ?? (async () => undefined)}
      onDemo={props.onDemo ?? (async () => undefined)} />{overlay}</>;
  }

  const handleTabChange = (tab: 'networks' | 'settings') => {
    setActiveTab(tab);
    if (tab === 'networks') appStore.navigate({ type: 'changeApp' });
  };

  const content = (() => {
    if (activeTab === 'settings') {
      return <SpeechSettingsScreen config={props.speechConfig} onSave={props.onSaveSpeech}
        rewriteConfig={props.rewriteConfig} onSaveRewrite={props.onSaveRewrite} onTestRewrite={props.onTestRewrite}
        apiConfig={props.apiConfig} connection={connection} onLogout={() => { void props.onLogout(); }} version={appVersion} />;
    }

    if (route.name === 'networks') {
      return <NetworksScreen accounts={props.accounts} chats={allChats(props.accounts, props.chats)} onSelect={accountID => appStore.navigate({ type: 'selectAccount', accountID })} />;
    }

    if (route.name === 'chats') {
      const account = props.accounts.find(item => item.accountID === route.accountID);
      if (!account) return <StatusView title="Account unavailable" message="Reconnect to refresh your Beeper accounts." error />;
      const chats = appStore.chatsFor(route.accountID, route.archived);
      return <>
        {loadError && <p className="inline-error" role="alert">{loadError}</p>}
        <ChatListScreen account={account} chats={chats.length ? chats : props.chats} archived={route.archived} config={props.apiConfig}
          loading={appStore.loadStateFor(`chats:${route.accountID}`) !== 'ready' && appStore.loadStateFor(`chats:${route.accountID}`) !== 'error'}
          onToggleArchive={archived => appStore.navigate({ type: 'showArchived', archived })}
          onSelect={chatID => appStore.navigate({ type: 'openChat', chatID })}
          onBack={() => appStore.navigate({ type: 'changeApp' })} />
      </>;
    }

    const accountChats = [...appStore.chatsFor(route.accountID, false), ...appStore.chatsFor(route.accountID, true)];
    const chat = accountChats.find(item => item.id === route.chatID)
      || props.chats.find(item => item.accountID === route.accountID && item.id === route.chatID);
    if (!chat) return <StatusView title="Loading conversation" message="Fetching the selected chat…" />;
    return <ConversationScreen chat={chat} messages={appStore.messagesFor(route.accountID, route.chatID)}
      draft={appStore.draftFor(route.accountID, route.chatID)}
      onDraftChange={text => appStore.setDraft(route.accountID, route.chatID, text)}
      replyTarget={appStore.replyTargetFor(route.accountID, route.chatID)}
      onClearReply={() => appStore.clearReplyTarget(route.accountID, route.chatID)}
      beeperConfig={props.apiConfig}
      network={props.accounts.find(account => account.accountID === route.accountID)?.network}
      onReply={message => appStore.setReplyTarget(route.accountID, route.chatID, message)}
      hasOlder={appStore.historyFor(route.accountID, route.chatID).hasMore}
      onLoadOlder={() => loadOlderMessages(route.accountID, route.chatID)}
      loading={appStore.loadStateFor(`messages:${route.accountID}:${route.chatID}`) !== 'ready'}
      onBack={() => appStore.navigate({ type: 'back', archived: chat.isArchived })}
      onArchive={(chatID, archived) => {
        void appStore.setArchiveState(route.accountID, chatID, archived)
          .then(() => appStore.navigate({ type: 'back', archived: chat.isArchived }))
          .catch(() => setLoadError('Archive change failed. The conversation was not moved.'));
      }}
      onSend={async text => {
        if (!client) throw new Error('Beeper is not connected');
        try {
          const replyToMessageID = appStore.replyTargetFor(route.accountID, route.chatID)?.messageID;
          await client.sendMessage(route.chatID, { text, ...(replyToMessageID ? { replyToMessageID } : {}) });
          if (replyToMessageID && appStore.replyTargetFor(route.accountID, route.chatID)?.messageID === replyToMessageID) {
            appStore.clearReplyTarget(route.accountID, route.chatID);
          }
          appStore.setDraft(route.accountID, route.chatID, '');
          await loadMessages(route.accountID, route.chatID);
        } catch {
          throw new Error('Message could not be sent');
        }
      }} />;
  })();

  const immersive = activeTab === 'networks' && route.name === 'conversation';
  const notice = connectionStatus(connection).notice;
  return <>
    <div className={`phone-layout${immersive ? ' immersive' : ''}`}>
      <div className="phone-content">
        {notice && <p className="inline-error" role="alert">{notice}</p>}
        {content}
      </div>
      {!immersive && <BottomNav activeTab={activeTab} onTabChange={handleTabChange} />}
    </div>
    {overlay}
  </>;
}

/** Keep the splash up at least briefly so it never flashes, then fade it out. */
const SPLASH_MIN_MS = 600;
const SPLASH_FADE_MS = 220;
function useSplash(loading: boolean): { visible: boolean } {
  const shownAt = useRef(Date.now());
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    if (loading) { setVisible(true); return; }
    const wait = Math.max(0, SPLASH_MIN_MS - (Date.now() - shownAt.current)) + SPLASH_FADE_MS;
    const timer = setTimeout(() => setVisible(false), wait);
    return () => clearTimeout(timer);
  }, [loading]);
  return { visible };
}

/** Network tiles count unread across every chat page loaded so far. */
function allChats(accounts: BeeperAccount[], fallback: BeeperChat[]): BeeperChat[] {
  const loaded = accounts.flatMap(account => [...appStore.chatsFor(account.accountID, false), ...appStore.chatsFor(account.accountID, true)]);
  return loaded.length ? loaded : fallback;
}

/** A chat this phone hasn't loaded may be new on any account, so it counts as this one's too. */
function chatBelongsTo(chatID: string, accountID: string): boolean {
  const chat = Object.values(appStore.getState().chats).flat().find(candidate => candidate.id === chatID);
  return !chat || chat.accountID === accountID;
}
