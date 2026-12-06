export interface ImageJob {
  containerID: number;
  containerName: string;
  cacheKey: string;
  load(): Promise<number[] | Uint8Array | ArrayBuffer | string>;
}

interface ImageBridge {
  updateImageRawData(update: {
    containerID: number;
    containerName: string;
    imageData: number[] | Uint8Array | ArrayBuffer | string;
  }): Promise<string>;
}

export const imageJobSignature = (jobs: ImageJob[]): string =>
  JSON.stringify(jobs.map(job => [job.containerID, job.containerName, job.cacheKey]));

/** Load/send sequentially and stop as soon as a newer page owns the display. */
export async function runImageJobs(bridge: ImageBridge, jobs: ImageJob[], isCurrent: () => boolean): Promise<void> {
  for (const job of jobs) {
    if (!isCurrent()) return;
    const imageData = await job.load();
    if (!isCurrent()) return;
    const result = await bridge.updateImageRawData({ containerID: job.containerID, containerName: job.containerName, imageData });
    if (result !== 'success') throw new Error(`Glasses image update failed: ${result}`);
  }
}
