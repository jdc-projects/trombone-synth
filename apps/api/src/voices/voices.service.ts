import { Injectable } from '@nestjs/common';
import { VOICES, type VoiceList } from '@trombone-synth/contracts';

@Injectable()
export class VoicesService {
  list(): VoiceList {
    return { voices: [...VOICES] };
  }
}
