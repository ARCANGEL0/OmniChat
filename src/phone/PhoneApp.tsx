import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { appStore } from '../state/appStore';
import { loadPersistedRoute, savePersistedRoute } from '../state/persistence';
import { BeeperClient, type BeeperAccount, type BeeperChat } from '../services/beeperClient';
import { getConfig, updateConfig, type SpeechApiConfig } from '../services';
import type { SpeechProviderId } from '../services/speech';
import { SetupScreen } from './screens/SetupScreen';
import { NetworksScreen } from './screens/NetworksScreen';
import { ChatListScreen } from './screens/ChatListScreen';
import { ConversationScreen } from './screens/ConversationScreen';
import { SpeechSettingsScreen } from './screens/SpeechSettingsScreen';
import { StatusView } from './components/StatusView';
import { BottomNav } from './components/BottomNav';
import { connectionErrorMessage } from '../services/connection';
import { startBeeperPolling } from '../services/polling';
import type { RewriteApiConfig } from '../services';
import type { AISettings } from '../services/ai';

interface PhoneAppProps {
  isLoading: boolean;
  isAuthenticated: boolean;
  accounts: BeeperAccount[];
  chats: BeeperChat[];
  apiConfig: { baseUrl: string; token: string } | null;
  savedApiConfig?: { baseUrl: string; token: string } | null;
  speechConfig: SpeechApiConfig | null;
  rewriteConfig?: RewriteApiConfig | null;
  onSaveRewrite?(config: RewriteApiConfig): Promise<void>;
  onTestRewrite?(config: AISettings): Promise<number>;
  startupError?: string;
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
        return;
      } catch (error) { lastError = error; }
    }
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
    } catch {
      if (appStore.isLatestRequest(scope, generation)) setLoadError('Could not load this conversation. Try reopening it.');
    }
  }, [client]);

  useEffect(() => {
    if (route.name === 'chats') void loadAccount(route.accountID);
    if (route.name === 'conversation') void loadMessages(route.accountID, route.chatID);
  }, [route, loadAccount, loadMessages]);

  useEffect(() => {
    if (!client || (import.meta.env.DEV && import.meta.env.VITE_OMNICHAT_DEMO === '1')) return;
    if (route.name !== 'conversation' && route.name !== 'chats') return;
    const load = route.name === 'conversation'
      ? () => loadMessages(route.accountID, route.chatID)
      : () => loadAccount(route.accountID);
    return startBeeperPolling(load, route.name === 'conversation' ? 3000 : 15000);
  }, [client, route, loadAccount, loadMessages]);

  if (props.isLoading) return <StatusView title="Opening OmniChat" message="Restoring your connection and workspaces…" />;
  if (!props.isAuthenticated) return <SetupScreen initialError={props.startupError} initialConfig={props.savedApiConfig} onConnect={async (url, token) => {
    const connected = await props.onConnect(url, token);
    if (!connected) throw new Error('Could not connect. Check the URL, token, and network access.');
  }} />;

  const handleTabChange = (tab: 'networks' | 'settings') => {
    setActiveTab(tab);
    if (tab === 'networks') appStore.navigate({ type: 'changeApp' });
  };

  const content = (() => {
    if (activeTab === 'settings') {
      return <SpeechSettingsScreen config={props.speechConfig} onSave={props.onSaveSpeech} onClose={() => setActiveTab('networks')}
        rewriteConfig={props.rewriteConfig} onSaveRewrite={props.onSaveRewrite} onTestRewrite={props.onTestRewrite} />;
    }

    if (route.name === 'networks') {
      return <NetworksScreen accounts={props.accounts} chats={props.chats} onSelect={accountID => appStore.navigate({ type: 'selectAccount', accountID })} />;
    }

    if (route.name === 'chats') {
      const account = props.accounts.find(item => item.accountID === route.accountID);
      if (!account) return <StatusView title="Account unavailable" message="Reconnect to refresh your Beeper accounts." error />;
      const chats = appStore.chatsFor(route.accountID, route.archived);
      return <>
        {loadError && <p className="inline-error" role="alert">{loadError}</p>}
        <ChatListScreen account={account} chats={chats.length ? chats : props.chats} archived={route.archived}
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

  return (
    <div className="phone-layout">
      <div className="phone-content">{content}</div>
      <BottomNav activeTab={activeTab} onTabChange={handleTabChange} onLogout={() => { void props.onLogout(); }} />
    </div>
  );
}
