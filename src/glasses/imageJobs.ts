import { ImageRawDataUpdate } from '@evenrealities/even_hub_sdk';

export interface ImageJob {
  containerID: number;
  containerName: string;
  cacheKey: string;
  load(): Promise<number[] | Uint8Array | ArrayBuffer | string>;
}

interface ImageBridge {
  updateImageRawData(update: ImageRawDataUpdate): Promise<string>;
}

export const imageJobSignature = (jobs: ImageJob[]): string =>
  JSON.stringify(jobs.map(job => [job.containerID, job.containerName, job.cacheKey]));

/** Load/send sequentially and stop as soon as a newer page owns the display. */
export async function runImageJobs(bridge: ImageBridge, jobs: ImageJob[], isCurrent: () => boolean): Promise<void> {
  for (const job of jobs) {
    if (!isCurrent()) return;
    const imageData = await job.load();
    if (!isCurrent()) return;
    const normalized = imageData instanceof Uint8Array
      ? Array.from(imageData)
      : imageData instanceof ArrayBuffer
        ? Array.from(new Uint8Array(imageData))
        : imageData;
    const result = await bridge.updateImageRawData(new ImageRawDataUpdate({ containerID: job.containerID, containerName: job.containerName, imageData: normalized }));
    if (result !== 'success') throw new Error(`Glasses image update failed: ${result}`);
  }
}
