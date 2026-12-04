export class RenderQueue {
  private chain: Promise<void> = Promise.resolve();
  private generation = 0;

  enqueue(operation: () => Promise<void>): Promise<boolean> {
    const generation = ++this.generation;
    const result = this.chain.then(async () => {
      if (generation !== this.generation) return false;
      await operation();
      return generation === this.generation;
    });
    this.chain = result.then(() => undefined, () => undefined);
    return result;
  }

  invalidate(): void {
    this.generation += 1;
  }
}
