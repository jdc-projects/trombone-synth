import { Controller, Get, Header, Inject, NotFoundException, Param } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiProduces } from '@nestjs/swagger';
import { melodyListSchema, type MelodyList } from '@trombone-synth/contracts';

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
  @ApiNotFoundResponse({ description: 'No melody with this id' })
  // Library files change only with a deployment, and the edge must not share them.
  @Header('cache-control', 'private, max-age=3600')
  @Header('content-type', 'audio/midi')
  midi(@Param('id') id: string): Buffer {
    const midi = this.melodies.midi(id);
    if (!midi) throw new NotFoundException(`No melody "${id}"`);
    return Buffer.from(midi);
  }
}
