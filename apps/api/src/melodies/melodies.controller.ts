import { Controller, Get, Header, Inject, NotFoundException, Param } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiProduces } from '@nestjs/swagger';
import {
  errorSchema,
  MELODY_ID_PATTERN,
  melodyIdSchema,
  melodyListSchema,
  voiceIdSchema,
  type MelodyList,
} from '@trombone-synth/contracts';

import { MelodiesService } from './melodies.service.ts';

@Controller('melodies')
export class MelodiesController {
  constructor(@Inject(MelodiesService) private readonly melodies: MelodiesService) {}

  @Get()
  @ApiOkResponse({ standardSchema: melodyListSchema })
  list(): MelodyList {
    return this.melodies.list();
  }

  @Get(':id/midi')
  @ApiProduces('audio/midi')
  @ApiOkResponse({
    description: 'Standard MIDI file',
    schema: { type: 'string', format: 'binary' },
  })
  @ApiParam({ name: 'id', schema: { type: 'string', pattern: MELODY_ID_PATTERN } })
  @ApiNotFoundResponse({ description: 'No melody with this id', standardSchema: errorSchema })
  // Library files change only with a deployment, and the edge must not share them.
  @Header('cache-control', 'private, max-age=3600')
  @Header('content-type', 'audio/midi')
  midi(@Param('id') id: string): Buffer {
    const midi = melodyIdSchema.safeParse(id).success ? this.melodies.midi(id) : undefined;
    // The id is not echoed back, so nothing a caller sends is reflected in the response.
    if (!midi) throw new NotFoundException('No such melody');
    return Buffer.from(midi);
  }

  @Get(':id/recordings/:voice')
  @ApiProduces('audio/flac')
  @ApiOkResponse({
    description: 'The real recording of a test tune in one of my voices, as recorded',
    schema: { type: 'string', format: 'binary' },
  })
  @ApiParam({ name: 'id', schema: { type: 'string', pattern: MELODY_ID_PATTERN } })
  @ApiParam({ name: 'voice', schema: { type: 'string', enum: voiceIdSchema.options } })
  @ApiNotFoundResponse({
    description: 'No recording of this melody in this voice',
    standardSchema: errorSchema,
  })
  @Header('cache-control', 'private, max-age=3600')
  @Header('content-type', 'audio/flac')
  recording(@Param('id') id: string, @Param('voice') voice: string): Buffer {
    const melody = melodyIdSchema.safeParse(id);
    const parsed = voiceIdSchema.safeParse(voice);
    const recording =
      melody.success && parsed.success ? this.melodies.recording(id, parsed.data) : undefined;
    if (!recording) throw new NotFoundException('No such recording');
    return Buffer.from(recording);
  }
}
