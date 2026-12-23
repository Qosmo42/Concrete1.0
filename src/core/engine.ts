import { SocialAdapter, Post, PostResult } from '../types.js';

export class Engine {
  private adapters = new Map<string, SocialAdapter>();
  private queue: Array<{ adapter: string; post: Post; retries: number }> = [];

  register(adapter: SocialAdapter) {
    this.adapters.set(adapter.name, adapter);
  }

  async enqueue(adapterName: string, post: Post) {
    if (!this.adapters.has(adapterName)) {
      throw new Error(`Unknown adapter: ${adapterName}`);
    }
    this.queue.push({ adapter: adapterName, post, retries: 0 });
  }

  async processNext(): Promise<PostResult | null> {
    const job = this.queue.shift();
    if (!job) return null;

    const adapter = this.adapters.get(job.adapter)!;
    try {
      return await adapter.publish(job.post);
    } catch (err) {
      if (job.retries < 3) {
        job.retries++;
        this.queue.push(job);
      }
      throw err;
    }
  }
}
