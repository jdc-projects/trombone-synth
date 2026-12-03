import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOkResponse } from '@nestjs/swagger';
import { z } from 'zod';

import { Database } from '../database/database.ts';

const healthSchema = z.object({
  status: z.literal('ok'),
  // Reported, never a reason to be unready: without the database only voting stops.
  database: z.enum(['up', 'down', 'none']),
});

@Controller('health')
export class HealthController {
  constructor(@Inject(Database) private readonly database: Database) {}

  @Get()
  @ApiOkResponse({ standardSchema: healthSchema })
  check(): z.infer<typeof healthSchema> {
    return { status: 'ok', database: this.database.state() };
  }
}
