import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import {
  errorSchema,
  renderRequestSchema,
  renderSchema,
  type Render,
  type RenderRequest,
} from '@trombone-synth/contracts';

import { RendersService } from './renders.service.ts';

@Controller('renders')
export class RendersController {
  constructor(@Inject(RendersService) private readonly renders: RendersService) {}

  @Post()
  @HttpCode(200)
  @ApiOkResponse({ description: 'The curves for the model', standardSchema: renderSchema })
  @ApiBadRequestResponse({ description: 'Malformed request', standardSchema: errorSchema })
  @ApiNotFoundResponse({ description: 'No melody with this id', standardSchema: errorSchema })
  @ApiUnprocessableEntityResponse({
    description: 'Not a readable melody, or longer than 60 s',
    standardSchema: errorSchema,
  })
  create(@Body({ schema: renderRequestSchema }) request: RenderRequest): Render {
    return this.renders.render(request);
  }
}
