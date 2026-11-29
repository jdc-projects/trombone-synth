import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOkResponse } from '@nestjs/swagger';
import { voiceListSchema, type VoiceList } from '@trombone-synth/contracts';

import { VoicesService } from './voices.service.ts';

@Controller('voices')
export class VoicesController {
  constructor(@Inject(VoicesService) private readonly voices: VoicesService) {}

  @Get()
  @ApiOkResponse({ standardSchema: voiceListSchema })
  list(): VoiceList {
    return this.voices.list();
  }
}
