import { useEffect, useState, useCallback, useRef } from 'react';
import { GlassesUI } from './glasses/GlassesUI';
import { Disclaimer } from './components/Disclaimer';
import { PhoneApp } from './phone/PhoneApp';
import { connectionStatus, type Connection } from './phone/connectionStatus';
import type { SpeechProviderId } from './services/speech';
import type { AISettings } from './services/ai';
import { appStore } from './state/appStore';
import { connectToBeeper, connectionErrorMessage } from './services/connection';
import {
  type BeeperAccount, type BeeperChat, type BeeperConfig,
  getApiConfig, getSpeechApiConfig,
  updateApiConfig, updateSpeechApiConfig, clearApiConfig,
  clearLastOpenedState, getDisclaimerAcknowledgedCount,
  acknowledgeDisclaimer, type SpeechApiConfig,
  getRewriteApiConfig, updateRewriteApiConfig, clearRewriteApiConfig,
  testRewriteProvider, type RewriteApiConfig,
  getPairingCode, savePairingCode, clearPairingCode,
} from './services';
import { RelayConnection } from './services/relayConnection';
import { createDemoTransport, DEMO_BASE_URL } from './services/demoTransport';
import { setRemoteFetch } from './services/netFetch';
import { readPairingCode } from './relay/pairing';
import { RELAY_ORIGIN } from './relay/origin';

/** Private builds can still connect straight to a Beeper URL; store builds only pair through the relay. */
const DIRECT_BUILD = import.meta.env.VITE_OMNICHAT_DIRECT === '1';
/** What BeeperClient sees as the server when paired. The relay transport answers it; nothing is fetched there. */
const RELAY_BEEPER_URL = `${RELAY_ORIGIN}/beeper`;

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [accounts, setAccounts] = useState<BeeperAccount[]>([]);
  const [chats, setChats] = useState<BeeperChat[]>([]);
  const [apiConfig, setApiConfig] = useState<BeeperConfig | null>(null);
  const [savedApiConfig, setSavedApiConfig] = useState<{ baseUrl: string; token: string } | null>(null);
  const [speechConfig, setSpeechConfig] = useState<SpeechApiConfig | null>(null);
  const [rewriteConfig, setRewriteConfig] = useState<RewriteApiConfig | null>(null);
  const [startupError, setStartupError] = useState('');
  const [connection, setConnection] = useState<Connection>({ mode: 'none' });
  const relayRef = useRef<RelayConnection | null>(null);
  const previousServerRef = useRef('');
  const [showDisclaimer, setShowDisclaimer] = useState(false);
  const [disclaimerAckCount, setDisclaimerAckCount] = useState(0);

  const loadRealData = useCallback(async (config: BeeperConfig) => {
    const connected = await connectToBeeper(config);
    setAccounts(connected.accounts);
    // The simulator scripts in tests/simulator wait for this line.
    console.log('[OmniChat] accounts ready', connected.accounts.length);
    setChats(connected.chats);
  }, []);

  const stopRelay = useCallback(() => {
    relayRef.current?.close();
    relayRef.current = null;
    setRemoteFetch(undefined);
  }, []);

  /** Joins the relay room for this pairing code. Data loads once the computer answers. */
  const startRelay = useCallback((code: string, options: { waitForComputer?: boolean } = {}): BeeperConfig => {
    stopRelay();
    const relay = new RelayConnection(readPairingCode(code), options);
    relayRef.current = relay;
    relay.onChange(() => setConnection({ mode: 'relay', relay: relay.state, beeper: relay.beeper, live: relay.live }));
    relay.connect();
    setRemoteFetch((url, init) => relay.fetchRemote(url, init));
    setConnection({ mode: 'relay', relay: relay.state });
    return { baseUrl: RELAY_BEEPER_URL, token: 'relay', transport: relay };
  }, [stopRelay]);

  const openPaired = useCallback(async (config: BeeperConfig) => {
    await loadRealData(config);
    setApiConfig(config);
    setStartupError('');
    setIsAuthenticated(true);
  }, [loadRealData]);

  useEffect(() => {
    async function init() {
      try {
        if (import.meta.env.DEV && import.meta.env.VITE_OMNICHAT_DEMO === '1') {
          const demoConfig = { baseUrl: window.location.origin, token: 'demo-token' };
          appStore.restore({ name: 'networks' });
          await loadRealData(demoConfig);
          setApiConfig(demoConfig);
          setSavedApiConfig(demoConfig);
          setSpeechConfig({ baseUrl: `${window.location.origin}/v1/stt`, token: 'demo-token', model: 'fixture-stt' });
          setRewriteConfig({ provider: 'custom', baseUrl: `${window.location.origin}/v1/rewrite`, token: 'demo-token', model: 'fixture-rewrite' });
          setIsAuthenticated(true);
          setIsLoading(false);
          return;
        }
        const ackCount = await getDisclaimerAcknowledgedCount();
        setDisclaimerAckCount(ackCount);
        if (ackCount < 3) setShowDisclaimer(true);
        setSpeechConfig(await getSpeechApiConfig());
        setRewriteConfig(await getRewriteApiConfig());

        const code = await getPairingCode();
        if (code) {
          try {
            await openPaired(startRelay(code));
          } catch (error) {
            // Still paired: the computer may just be off. The connection retries when it comes back.
            setStartupError(connectionErrorMessage(error));
          }
          return;
        }
        const config = DIRECT_BUILD ? await getApiConfig() : null;
        setSavedApiConfig(config?.token ? { baseUrl: config.baseUrl, token: config.token } : null);
        if (config?.token) {
          try {
            await openPaired({ baseUrl: config.baseUrl, token: config.token });
            setConnection({ mode: 'direct' });
          } catch (error) {
            setStartupError(connectionErrorMessage(error));
          }
        }
      } finally {
        setIsLoading(false);
      }
    }
    void init();
  }, [loadRealData, openPaired, startRelay]);

  // A paired phone opened while the computer was off loads as soon as the Bridge answers.
  useEffect(() => {
    const relay = relayRef.current;
    if (connection.mode !== 'relay' || connection.relay !== 'ready' || isAuthenticated || !startupError || !relay) return;
    void openPaired({ baseUrl: RELAY_BEEPER_URL, token: 'relay', transport: relay }).catch(error => setStartupError(connectionErrorMessage(error)));
  }, [connection, isAuthenticated, startupError, openPaired]);

  const handlePair = useCallback(async (code: string) => {
    const config = startRelay(code);
    try {
      await openPaired(config);
    } catch (error) {
      stopRelay();
      setConnection({ mode: 'none' });
      throw new Error(connectionErrorMessage(error));
    }
    await savePairingCode(code.trim());
  }, [openPaired, startRelay, stopRelay]);

  /** Pairing by code: the phone shows the code and waits, however long the user takes to type it on the computer. */
  const handlePairByCode = useCallback(async (code: string, signal: AbortSignal) => {
    const config = startRelay(code, { waitForComputer: true });
    try {
      await relayRef.current!.waitUntilReady(signal);
      await openPaired(config);
    } catch (error) {
      stopRelay();
      setConnection({ mode: 'none' });
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      throw new Error(connectionErrorMessage(error));
    }
    await savePairingCode(code);
  }, [openPaired, startRelay, stopRelay]);

  const handleDemo = useCallback(async () => {
    stopRelay();
    const transport = createDemoTransport();
    setRemoteFetch(transport.fetchRemote);
    // Voice replies work in the demo without a provider; the user's own settings are left alone.
    setSpeechConfig(current => current ?? { baseUrl: `${DEMO_BASE_URL}/v1/stt`, token: 'demo', model: 'demo' });
    setRewriteConfig(current => current ?? { provider: 'custom', baseUrl: `${DEMO_BASE_URL}/v1/rewrite`, token: 'demo', model: 'demo' });
    appStore.restore({ name: 'networks' });
    await openPaired({ baseUrl: DEMO_BASE_URL, token: 'demo', transport });
    setConnection({ mode: 'demo' });
  }, [openPaired, stopRelay]);

  const handleSaveSettings = useCallback(async (baseUrl: string, token: string): Promise<boolean> => {
    try {
      stopRelay();
      await openPaired({ baseUrl, token });
      await updateApiConfig(baseUrl, token);
      setSavedApiConfig({ baseUrl, token });
      setConnection({ mode: 'direct' });
      return true;
    } catch (error) {
      setStartupError(connectionErrorMessage(error));
      throw error;
    }
  }, [openPaired, stopRelay]);

  const handleSaveSpeechSettings = useCallback(async (baseUrl: string, token: string, model: string, provider: SpeechProviderId, language: string) => {
    const next = { baseUrl: baseUrl.trim(), token: token.trim(), model: model.trim(), provider, language };
    await updateSpeechApiConfig(next.baseUrl, next.token, next.model, next.provider, next.language);
    setSpeechConfig(next);
  }, []);

  const handleSaveRewriteSettings = useCallback(async (next: RewriteApiConfig) => {
    if (!next.baseUrl.trim()) await clearRewriteApiConfig();
    else await updateRewriteApiConfig(next);
    setRewriteConfig(next.baseUrl.trim() ? next : null);
  }, []);

  const handleTestRewrite = useCallback(async (config: AISettings) => testRewriteProvider(config), []);

  useEffect(() => {
    const identity = apiConfig ? `${apiConfig.baseUrl}|${apiConfig.token}` : '';
    if (previousServerRef.current && previousServerRef.current !== identity) appStore.reset();
    previousServerRef.current = identity;
  }, [apiConfig]);

  const handleLogout = useCallback(async () => {
    const wasDemo = connection.mode === 'demo';
    stopRelay();
    appStore.reset();
    setIsAuthenticated(false);
    setAccounts([]);
    setChats([]);
    setApiConfig(null);
    setStartupError('');
    setConnection({ mode: 'none' });
    if (wasDemo) {
      setSpeechConfig(await getSpeechApiConfig());
      setRewriteConfig(await getRewriteApiConfig());
      return;
    }
    setSavedApiConfig(null);
    setRewriteConfig(null);
    await clearPairingCode();
    await clearRewriteApiConfig();
    await clearApiConfig();
    await clearLastOpenedState();
  }, [connection.mode, stopRelay]);

  const handleAcknowledgeDisclaimer = useCallback(async () => {
    await acknowledgeDisclaimer();
    setDisclaimerAckCount(previous => previous + 1);
    setShowDisclaimer(false);
  }, []);

  const waitingForComputer = connection.mode === 'relay' && !isAuthenticated && connection.relay !== 'unpaired' && Boolean(startupError);
  const glassesPhase = isLoading ? 'connecting' : isAuthenticated ? 'ready' : waitingForComputer ? 'waiting' : startupError ? 'error' : 'setup';
  const status = connectionStatus(connection);
  const glassesOffline = status.tone === 'offline' ? status.label : undefined;

  return <>
    {showDisclaimer && <Disclaimer onAcknowledge={handleAcknowledgeDisclaimer} remainingCount={3 - disclaimerAckCount - 1} />}
    <GlassesUI beeperConfig={apiConfig} speechConfig={speechConfig} rewriteConfig={rewriteConfig} accounts={accounts}
      connection={{ phase: glassesPhase, message: startupError, offline: glassesOffline }} />
    <PhoneApp
      isLoading={isLoading}
      isAuthenticated={isAuthenticated}
      accounts={accounts}
      chats={chats}
      apiConfig={apiConfig}
      savedApiConfig={savedApiConfig}
      speechConfig={speechConfig}
      rewriteConfig={rewriteConfig}
      onSaveRewrite={handleSaveRewriteSettings}
      onTestRewrite={handleTestRewrite}
      startupError={startupError}
      connection={connection}
      directConnect={DIRECT_BUILD}
      onPair={handlePair}
      onPairByCode={handlePairByCode}
      onDemo={handleDemo}
      onConnect={handleSaveSettings}
      onLogout={handleLogout}
      onSaveSpeech={handleSaveSpeechSettings}
    />
  </>;
}
