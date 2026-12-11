import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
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
  keptRendersQuerySchema,
  keptRendersSchema,
  renderJobSchema,
  renderLookupSchema,
  renderRequestSchema,
  renderSchema,
  type KeptRenders,
  type KeptRendersQuery,
  type Render,
  type RenderJob,
  type RenderLookup,
  type RenderRequest,
} from '@trombone-synth/contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { client } from '../client.ts';
import { RendersService } from './renders.service.ts';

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
    description: 'Rendering is unavailable',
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

  // Never starts a render, so costs nothing and takes nothing from the limits.
  @Post('lookup')
  @HttpCode(200)
  @Header('cache-control', 'no-store')
  @ApiOkResponse({
    description: 'The kept render of the melody, with its curves; null if none is kept',
    standardSchema: renderLookupSchema,
  })
  @ApiBadRequestResponse({ description: 'Malformed request', standardSchema: errorSchema })
  @ApiNotFoundResponse({ description: 'No melody with this id', standardSchema: errorSchema })
  @ApiUnprocessableEntityResponse({
    description: 'Not a readable melody, or longer than 60 s',
    standardSchema: errorSchema,
  })
  @ApiServiceUnavailableResponse({
    description: 'Rendering is unavailable',
    standardSchema: errorSchema,
  })
  lookup(@Body({ schema: renderRequestSchema }) request: RenderRequest): Promise<RenderLookup> {
    return this.renders.lookup(request);
  }

  @Get('kept')
  @Header('cache-control', 'no-cache')
  @ApiOkResponse({
    description: 'The library melodies whose render in the voice and variant is kept',
    standardSchema: keptRendersSchema,
  })
  @ApiBadRequestResponse({ description: 'Malformed request', standardSchema: errorSchema })
  @ApiServiceUnavailableResponse({
    description: 'The record of kept renders is unavailable',
    standardSchema: errorSchema,
  })
  kept(@Query({ schema: keptRendersQuerySchema }) query: KeptRendersQuery): Promise<KeptRenders> {
    return this.renders.keptMelodies(query);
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
