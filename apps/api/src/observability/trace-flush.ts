import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { flushObservability } from '@trombone-synth/observability';

/** Sends the spans still batched when the API shuts down, as it does on SIGTERM. */
@Injectable()
export class TraceFlush implements OnApplicationShutdown {
  onApplicationShutdown(): Promise<void> {
    return flushObservability();
  }
}
