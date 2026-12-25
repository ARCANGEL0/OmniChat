import omniIconUrl from '../../assets/omnichat-icon.png';

/** Black launch screen: centred mark and wordmark with an amber loader. */
export function SplashScreen({ status = 'Connecting to Beeper…', leaving = false }: { status?: string; leaving?: boolean }) {
  return (
    <div className={`splash${leaving ? ' leaving' : ''}`} role="status" aria-live="polite">
      <div className="splash-mark">
        <img className="splash-logo" src={omniIconUrl} alt="" width={72} height={72} />
        <span className="splash-wordmark">OMNICHAT</span>
        <span className="splash-dots" aria-hidden="true"><span /><span /><span /></span>
        <p className="splash-status">{status}</p>
      </div>
    </div>
  );
}
