/**
 * Short notes for the operator: logged, and posted to a webhook if one is set (Discord and Slack
 * both accept this JSON). At most one note per kind every 15 minutes, so a flood can't spam you.
 */
export class Alerts {
  private sent = new Map<string, number>();

  constructor(private readonly webhook: string | undefined, private readonly now: () => number = Date.now, private readonly cooldownMs = 15 * 60_000) {}

  send(kind: string, text: string): void {
    const time = this.now();
    if (time - (this.sent.get(kind) ?? -Infinity) < this.cooldownMs) return;
    this.sent.set(kind, time);
    console.log(`[relay] ${text}`);
    if (!this.webhook) return;
    const note = `OmniChat relay: ${text}`;
    void fetch(this.webhook, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: note, text: note }) }).catch(() => undefined);
  }
}
