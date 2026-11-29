import { Injectable } from '@nestjs/common';
import {
  VOICES,
  type VoiceId,
  type VoiceList,
  type VoiceManifest,
} from '@trombone-synth/contracts';

import { PROVISIONAL_MANIFESTS } from './provisional-manifests.ts';

@Injectable()
export class VoicesService {
  list(): VoiceList {
    return { voices: [...VOICES] };
  }

  manifest(id: VoiceId): VoiceManifest {
    return PROVISIONAL_MANIFESTS[id];
  }
}
