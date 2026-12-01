import { Body, Controller, Get, Header, Inject, Param, Post, Req, Res } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProduces,
  ApiServiceUnavailableResponse,
  ApiTooManyRequestsResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import {
  errorSchema,
  renderJobSchema,
  renderRequestSchema,
  renderSchema,
  type Render,
  type RenderJob,
  type RenderRequest,
} from '@trombone-synth/contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { RendersService } from './renders.service.ts';

/**
 * The client a rate limit counts against: the address the edge saw, which it appends last to
 * X-Forwarded-For. Earlier entries are whatever the client sent, so they are not trusted.
 */
function client(request: FastifyRequest): string {
  const forwarded = request.headers['x-forwarded-for'];
  const chain = (Array.isArray(forwarded) ? forwarded.join(',') : (forwarded ?? '')).split(',');
  return chain.at(-1)?.trim() || request.ip;
}

@Controller('renders')
export class RendersController {
  constructor(@Inject(RendersService) private readonly renders: RendersService) {}

  @Post()
  @ApiAcceptedResponse({
    description: 'The curves, and the model’s render started',
    standardSchema: renderSchema,
  })
  @ApiOkResponse({
    description: 'The curves; the voice has no deployed model',
    standardSchema: renderSchema,
  })
  @ApiBadRequestResponse({ description: 'Malformed request', standardSchema: errorSchema })
  @ApiNotFoundResponse({ description: 'No melody with this id', standardSchema: errorSchema })
  @ApiUnprocessableEntityResponse({
    description: 'Not a readable melody, or longer than 60 s',
    standardSchema: errorSchema,
  })
  @ApiTooManyRequestsResponse({
    description: 'Too many renders from this client',
    standardSchema: errorSchema,
  })
  @ApiServiceUnavailableResponse({
    description: 'Rendering paused: the daily allowance is used up, or rendering is unavailable',
    standardSchema: errorSchema,
  })
  async create(
    @Body({ schema: renderRequestSchema }) request: RenderRequest,
    @Req() http: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<Render> {
    const render = await this.renders.render(request, client(http));
    void reply.status(render.job ? 202 : 200);
    return render;
  }

  @Get(':id')
  @Header('cache-control', 'no-store')
  @ApiOkResponse({ description: 'The render’s progress', standardSchema: renderJobSchema })
  @ApiNotFoundResponse({ description: 'No such render', standardSchema: errorSchema })
  @ApiServiceUnavailableResponse({
    description: 'Rendering is unavailable',
    standardSchema: errorSchema,
  })
  status(@Param('id') id: string): Promise<RenderJob> {
    return this.renders.status(id);
  }

  @Get(':id/audio')
  @Header('content-type', 'audio/flac')
  @Header('content-disposition', 'attachment; filename="trombone.flac"')
  @ApiProduces('audio/flac')
  @ApiOkResponse({ description: 'The rendered audio, 48 kHz FLAC' })
  @ApiNotFoundResponse({ description: 'No audio for this render yet', standardSchema: errorSchema })
  @ApiServiceUnavailableResponse({
    description: 'Rendering is unavailable',
    standardSchema: errorSchema,
  })
  audio(@Param('id') id: string): Promise<Buffer> {
    return this.renders.audio(id);
  }
}
