import omniIconUrl from '../../assets/omnichat-icon.png';

interface OmniChatBrandProps {
  compact?: boolean;
}

export function OmniChatBrand({ compact = false }: OmniChatBrandProps) {
  return (
    <div className={`omnichat-brand${compact ? ' compact' : ''}`} aria-label="OmniChat">
      <img src={omniIconUrl} alt="" className="brand-logo" width={compact ? 24 : 32} height={compact ? 24 : 32} />
      <span className="brand-wordmark">OMNICHAT</span>
    </div>
  );
}
