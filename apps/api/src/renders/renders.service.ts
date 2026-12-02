import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  DEFAULT_VARIANT,
  FRAME_RATE_HZ,
  MAX_MELODY_SECONDS,
  type Render,
  type RenderJob,
  type RenderRequest,
} from '@trombone-synth/contracts';
import { MidiError, parseMelody, perform } from '@trombone-synth/performance';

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

@Injectable()
export class RendersService {
  constructor(
    @Inject(MelodiesService) private readonly melodies: MelodiesService,
    @Inject(VoicesService) private readonly voices: VoicesService,
    @Inject(RENDER_JOBS) private readonly jobs: RenderJobs | null,
    @Inject(MetricsService) private readonly metrics: MetricsService,
  ) {}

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
    const { f0Hz, loudnessDb } = prepared.curves;
    // The default is left out, so a request reads as it did before there were variants.
    const chosen = variant === DEFAULT_VARIANT ? {} : { variant };
    const job = await refusing(
      this.jobs.start({ version: 1, voice, ...chosen, f0Hz, loudnessDb }, version, client),
    );
    return { ...prepared, job };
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
