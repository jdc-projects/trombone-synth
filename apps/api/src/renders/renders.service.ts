import {
  type BeforeApplicationShutdown,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  DEFAULT_VARIANT,
  FRAME_RATE_HZ,
  MAX_MELODY_SECONDS,
  type InferenceRequest,
  type KeptRenders as KeptMelodies,
  type KeptRendersQuery,
  type Render,
  type RenderJob,
  type RenderLookup,
  type RenderRequest,
  type VariantId,
  type VoiceId,
} from '@trombone-synth/contracts';
import { MidiError, parseMelody, perform } from '@trombone-synth/performance';

import { KeptRenders } from '../database/kept-renders.ts';
import { DatabaseUnavailableError } from '../database/vote-totals.ts';
import { MelodiesService } from '../melodies/melodies.service.ts';
import { MetricsService } from '../metrics/metrics.service.ts';
import { VoicesService } from '../voices/voices.service.ts';
import { RenderJobs, RenderRefusal } from './render-jobs.ts';

export const RENDER_JOBS = Symbol('RENDER_JOBS');

/** A limit's refusal as the HTTP answer that explains it. */
async function refusing<T>(pending: Promise<T> | T): Promise<T> {
  try {
    return await pending;
  } catch (error) {
    if (!(error instanceof RenderRefusal)) throw error;
    const status =
      error.reason === 'rate' ? HttpStatus.TOO_MANY_REQUESTS : HttpStatus.SERVICE_UNAVAILABLE;
    throw new HttpException(error.message, status);
  }
}

/** What the model is sent; the default variant is left out, so a request reads as it did before. */
function inferenceInput(
  voice: VoiceId,
  variant: VariantId,
  { f0Hz, loudnessDb }: Render['curves'],
): InferenceRequest {
  const chosen = variant === DEFAULT_VARIANT ? {} : { variant };
  return { version: 1, voice, ...chosen, f0Hz, loudnessDb };
}

/**
 * How long a replica shutting down gives the renders it follows to answer and be saved: past
 * keeping one in storage (10 s at most). One waiting longer is taken over by another replica once
 * its lease lapses, as it is if the pod is killed first.
 */
const CLOSE_MS = 12_000;

@Injectable()
export class RendersService implements BeforeApplicationShutdown {
  /** Each library melody's render name, by release, melody, voice and variant: fixed for an image. */
  private readonly hashes = new Map<string, string>();

  constructor(
    @Inject(MelodiesService) private readonly melodies: MelodiesService,
    @Inject(VoicesService) private readonly voices: VoicesService,
    @Inject(RENDER_JOBS) private readonly jobs: RenderJobs | null,
    @Inject(MetricsService) private readonly metrics: MetricsService,
    @Inject(KeptRenders) private readonly kept: KeptRenders,
  ) {}

  /** Before Valkey closes: a render just answered is saved rather than asked for again. */
  async beforeApplicationShutdown(): Promise<void> {
    await this.jobs?.close(CLOSE_MS);
  }

  /**
   * The curves a render sends to the model, from a library melody or an upload, and the model's
   * render of them when the voice has a deployed model.
   */
  async render(request: RenderRequest, client: string): Promise<Render> {
    const { voice, variant = DEFAULT_VARIANT } = request;
    const prepared = this.curves(request);
    this.metrics.observeNotesMoved(voice, prepared.notesMoved);
    const version = this.voices.modelVersion(voice, variant);
    if (!version || !this.jobs) return { ...prepared, job: null };
    const input = inferenceInput(voice, variant, prepared.curves);
    const job = await refusing(this.jobs.start(input, version, client));
    return { ...prepared, job };
  }

  /** The model's render of the melody if it is kept, as `render` gives it; never starts one. */
  async lookup(request: RenderRequest): Promise<RenderLookup> {
    const { voice, variant = DEFAULT_VARIANT } = request;
    const prepared = this.curves(request);
    const version = this.voices.modelVersion(voice, variant);
    if (!version || !this.jobs) return { render: null };
    const input = inferenceInput(voice, variant, prepared.curves);
    const job = await refusing(this.jobs.kept(input, version));
    return { render: job ? { ...prepared, job } : null };
  }

  /** The library melodies whose render in the voice and variant is recorded as kept. */
  async keptMelodies({
    voice,
    variant = DEFAULT_VARIANT,
  }: KeptRendersQuery): Promise<KeptMelodies> {
    const version = this.voices.modelVersion(voice, variant);
    const jobs = this.jobs;
    if (!version || !jobs) return { melodies: [] };
    const byHash = new Map(
      this.melodies.list().melodies.map(({ id }) => {
        const key = JSON.stringify([version, id, voice, variant]);
        let hash = this.hashes.get(key);
        if (hash === undefined) {
          const { curves } = this.curves({ voice, variant, melody: id });
          hash = jobs.hashOf(inferenceInput(voice, variant, curves));
          this.hashes.set(key, hash);
        }
        return [hash, id] as const;
      }),
    );
    try {
      const kept = await this.kept.kept(version, [...byHash.keys()]);
      return { melodies: [...byHash].flatMap(([hash, id]) => (kept.has(hash) ? [id] : [])) };
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        throw new ServiceUnavailableException('The record of kept renders is unavailable.');
      }
      throw error;
    }
  }

  async status(id: string): Promise<RenderJob> {
    const job = await refusing(this.jobs?.status(id));
    if (!job) throw new NotFoundException('No such render');
    return job;
  }

  async audio(id: string): Promise<Buffer> {
    const audio = await refusing(this.jobs?.audio(id));
    if (!audio) throw new NotFoundException('No audio for this render');
    return audio;
  }

  private curves(request: RenderRequest): Omit<Render, 'job'> {
    const bytes =
      'melody' in request
        ? this.melodies.midi(request.melody)
        : Buffer.from(request.midiBase64, 'base64');
    // The id is not echoed back, so nothing a caller sends is reflected in the response.
    if (!bytes) throw new NotFoundException('No such melody');
    try {
      const melody = parseMelody(bytes);
      if (melody.duration > MAX_MELODY_SECONDS) {
        throw new MidiError(`The melody must last at most ${String(MAX_MELODY_SECONDS)} s.`);
      }
      const voice = this.voices.manifest(request.voice, request.variant);
      const { f0Hz, loudnessDb, notesMoved, notesClamped } = perform(melody, voice);
      return { curves: { frameRate: FRAME_RATE_HZ, f0Hz, loudnessDb }, notesMoved, notesClamped };
    } catch (error) {
      if (error instanceof MidiError) throw new UnprocessableEntityException(error.message);
      throw error;
    }
  }
}
