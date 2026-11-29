import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse } from '@nestjs/swagger';
import { z } from 'zod';

const healthSchema = z.object({ status: z.literal('ok') });

@Controller('health')
export class HealthController {
  @Get()
  @ApiOkResponse({ standardSchema: healthSchema })
  check(): z.infer<typeof healthSchema> {
    return { status: 'ok' };
  }
}
