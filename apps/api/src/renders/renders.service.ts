import {
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  FRAME_RATE_HZ,
  MAX_MELODY_SECONDS,
  type Render,
  type RenderRequest,
} from '@trombone-synth/contracts';
import { MidiError, parseMelody, perform } from '@trombone-synth/performance';

import { MelodiesService } from '../melodies/melodies.service.ts';
import { VoicesService } from '../voices/voices.service.ts';

@Injectable()
export class RendersService {
  constructor(
    @Inject(MelodiesService) private readonly melodies: MelodiesService,
    @Inject(VoicesService) private readonly voices: VoicesService,
  ) {}

  /** The curves a render sends to the model, from a library melody or an upload. */
  render(request: RenderRequest): Render {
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
      const voice = this.voices.manifest(request.voice);
      const { f0Hz, loudnessDb, notesMoved, notesClamped } = perform(melody, voice);
      return { curves: { frameRate: FRAME_RATE_HZ, f0Hz, loudnessDb }, notesMoved, notesClamped };
    } catch (error) {
      if (error instanceof MidiError) throw new UnprocessableEntityException(error.message);
      throw error;
    }
  }
}
