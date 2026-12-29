import styles from './Disclaimer.module.css';

// remainingCount is how many more launches will show this notice. It isn't printed.
export function Disclaimer({ onAcknowledge }: { onAcknowledge(): void; remainingCount: number }) {
  return (
    <div className={styles.backdrop}>
      <section className={styles.card}>
        <header className={styles.heading}>
          <span className={styles.badge}>⚠️</span>
          <h2>Important Notice</h2>
        </header>
        <div className={styles.body}>
          <p>
            OmniChat <strong>needs a computer</strong> running <strong>Beeper Desktop</strong> and <strong>OmniChat Bridge</strong>.
          </p>
          <p className={styles.steps}>
            Turn on Allow connections in Beeper Desktop under Settings → Integrations, then pair this phone with the Bridge.
            You can try the demo without either.
          </p>
        </div>
        <button type="button" className={styles.acknowledge} onClick={onAcknowledge}>I Acknowledge</button>
      </section>
    </div>
  );
}
