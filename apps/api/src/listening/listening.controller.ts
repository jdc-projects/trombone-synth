import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiProduces,
  ApiServiceUnavailableResponse,
  ApiTooManyRequestsResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import {
  errorSchema,
  listeningResultsSchema,
  pairRequestSchema,
  pairSchema,
  voteRequestSchema,
  voteResultSchema,
  type ListeningResults,
  type Pair,
  type PairRequest,
  type VoteRequest,
  type VoteResult,
} from '@trombone-synth/contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { client } from '../client.ts';
import { ListeningService } from './listening.service.ts';

const UNAVAILABLE = 'The test is not ready yet, or the database is unavailable';

@Controller('listening')
export class ListeningController {
  constructor(@Inject(ListeningService) private readonly listening: ListeningService) {}

  @Post('pairs')
  @Header('cache-control', 'no-store')
  @ApiCreatedResponse({
    description: 'Two clips of one passage from different sources, A and B',
    standardSchema: pairSchema,
  })
  @ApiTooManyRequestsResponse({
    description: 'Too many pairs from this client',
    standardSchema: errorSchema,
  })
  @ApiServiceUnavailableResponse({ description: UNAVAILABLE, standardSchema: errorSchema })
  pair(
    @Body({ schema: pairRequestSchema }) request: PairRequest,
    @Req() http: FastifyRequest,
  ): Promise<Pair> {
    return this.listening.pair(request, client(http));
  }

  @Post('votes')
  @HttpCode(200)
  @Header('cache-control', 'no-store')
  @ApiOkResponse({ description: 'Counted: what made A and B', standardSchema: voteResultSchema })
  @ApiNotFoundResponse({
    description: 'No such pair, or it has been answered',
    standardSchema: errorSchema,
  })
  @ApiUnprocessableEntityResponse({
    description: 'Answered before the clips could be heard',
    standardSchema: errorSchema,
  })
  @ApiTooManyRequestsResponse({
    description: 'Too many votes from this client',
    standardSchema: errorSchema,
  })
  @ApiServiceUnavailableResponse({ description: UNAVAILABLE, standardSchema: errorSchema })
  vote(
    @Body({ schema: voteRequestSchema }) request: VoteRequest,
    @Req() http: FastifyRequest,
  ): Promise<VoteResult> {
    return this.listening.vote(request, client(http));
  }

  // Each replica keeps the results for 30 s, and forgets them on a vote; a browser asks each time,
  // so a listener sees their own vote.
  @Get('results')
  @Header('cache-control', 'no-cache')
  @ApiOkResponse({
    description: 'Each source’s standing, strongest first',
    standardSchema: listeningResultsSchema,
  })
  @ApiServiceUnavailableResponse({
    description: 'The database is unavailable',
    standardSchema: errorSchema,
  })
  results(): Promise<ListeningResults> {
    return this.listening.results();
  }

  @Get('clips/:id')
  @ApiProduces('audio/flac')
  @ApiOkResponse({ description: 'A clip, as FLAC' })
  @ApiNotFoundResponse({
    description: 'No such clip, or the pool is not built here yet',
    standardSchema: errorSchema,
  })
  @ApiServiceUnavailableResponse({
    description: 'The clips cannot be reached',
    standardSchema: errorSchema,
  })
  async clip(
    @Param('id') id: string,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<Buffer> {
    const audio = await this.listening.clip(id);
    // A clip's id names its content, so it never changes; a refusal is not kept.
    void reply
      .header('content-type', 'audio/flac')
      .header('cache-control', 'private, max-age=86400, immutable');
    return audio;
  }
}
