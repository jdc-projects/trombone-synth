export interface paths {
  '/api/v1/health': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['HealthController_check_v1'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/listening/pairs': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post: operations['ListeningController_pair_v1'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/listening/votes': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post: operations['ListeningController_vote_v1'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/listening/results': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['ListeningController_results_v1'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/listening/clips/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['ListeningController_clip_v1'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/melodies': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['MelodiesController_list_v1'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/melodies/{id}/midi': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['MelodiesController_midi_v1'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/melodies/{id}/recordings/{voice}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['MelodiesController_recording_v1'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/renders': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post: operations['RendersController_create_v1'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/renders/lookup': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    post: operations['RendersController_lookup_v1'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/renders/kept': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['RendersController_kept_v1'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/renders/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['RendersController_status_v1'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/renders/{id}/audio': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['RendersController_audio_v1'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/api/v1/voices': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: operations['VoicesController_list_v1'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
}
export type webhooks = Record<string, never>;
export interface components {
  schemas: never;
  responses: never;
  parameters: never;
  requestBodies: never;
  headers: never;
  pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
  HealthController_check_v1: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            /** @enum {string} */
            status: 'ok';
            /** @enum {string} */
            database: 'up' | 'down' | 'none';
          };
        };
      };
    };
  };
  ListeningController_pair_v1: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': {
          round?: string;
        };
      };
    };
    responses: {
      /** @description Two clips of one passage from different sources, A and B */
      201: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            round: string;
            id: string;
            a: string;
            b: string;
            seconds: number;
          };
        };
      };
      /** @description Too many pairs from this client */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
      /** @description The test is not ready yet, or the database is unavailable */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
    };
  };
  ListeningController_vote_v1: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': {
          pair: string;
          /** @enum {string} */
          pick: 'a' | 'b';
        };
      };
    };
    responses: {
      /** @description Counted: what made A and B */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            a: {
              /** @enum {string} */
              source: 'sampled' | 'professional' | 'mine';
              /** @enum {string|null} */
              variant: 'default' | 'longer' | 'larger' | 'larger-longer' | 'second-seed' | null;
            };
            b: {
              /** @enum {string} */
              source: 'sampled' | 'professional' | 'mine';
              /** @enum {string|null} */
              variant: 'default' | 'longer' | 'larger' | 'larger-longer' | 'second-seed' | null;
            };
          };
        };
      };
      /** @description No such pair, or it has been answered */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
      /** @description Answered before the clips could be heard */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
      /** @description Too many votes from this client */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
      /** @description The test is not ready yet, or the database is unavailable */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
    };
  };
  ListeningController_results_v1: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Each source’s standing, strongest first */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            votes: number;
            standings: {
              /** @enum {string} */
              source: 'sampled' | 'professional' | 'mine';
              /** @enum {string|null} */
              variant: 'default' | 'longer' | 'larger' | 'larger-longer' | 'second-seed' | null;
              release: string | null;
              strength: number;
              low: number;
              high: number;
              votes: number;
              overSampled: {
                picked: number;
                of: number;
              } | null;
            }[];
          };
        };
      };
      /** @description The database is unavailable */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
    };
  };
  ListeningController_clip_v1: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description A clip, as FLAC */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description No such clip, or the pool is not built here yet */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'audio/flac': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
      /** @description The clips cannot be reached */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'audio/flac': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
    };
  };
  MelodiesController_list_v1: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            melodies: {
              id: string;
              title: string;
              /** @enum {string} */
              group: 'generated' | 'public-domain' | 'test';
              source: string;
              licence: string;
              durationSeconds: number;
              recordings: ('professional' | 'open' | 'cup' | 'harmon')[];
            }[];
          };
        };
      };
    };
  };
  MelodiesController_midi_v1: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Standard MIDI file */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'audio/midi': string;
        };
      };
      /** @description No melody with this id */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'audio/midi': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
    };
  };
  MelodiesController_recording_v1: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
        voice: 'professional' | 'open' | 'cup' | 'harmon';
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The real recording of a test tune in one of my voices, as recorded */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'audio/flac': string;
        };
      };
      /** @description No recording of this melody in this voice */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'audio/flac': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
    };
  };
  RendersController_create_v1: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json':
          | {
              /** @enum {string} */
              voice: 'professional' | 'open' | 'cup' | 'harmon';
              /** @enum {string} */
              variant?: 'default' | 'longer' | 'larger' | 'larger-longer';
              melody: string;
            }
          | {
              /** @enum {string} */
              voice: 'professional' | 'open' | 'cup' | 'harmon';
              /** @enum {string} */
              variant?: 'default' | 'longer' | 'larger' | 'larger-longer';
              /** Format: base64 */
              midiBase64: string;
            };
      };
    };
    responses: {
      /** @description The curves; the voice has no deployed model */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            curves: {
              /** @enum {number} */
              frameRate: 250;
              f0Hz: number[];
              loudnessDb: number[];
            };
            notesMoved: number;
            notesClamped: number;
            job: {
              id: string;
              /** @enum {string} */
              status: 'queued' | 'starting' | 'running' | 'completed' | 'failed';
              elapsedSeconds: number;
              error?: string;
              modelVersion?: string;
            } | null;
          };
        };
      };
      /** @description The curves, and the model’s render started */
      202: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            curves: {
              /** @enum {number} */
              frameRate: 250;
              f0Hz: number[];
              loudnessDb: number[];
            };
            notesMoved: number;
            notesClamped: number;
            job: {
              id: string;
              /** @enum {string} */
              status: 'queued' | 'starting' | 'running' | 'completed' | 'failed';
              elapsedSeconds: number;
              error?: string;
              modelVersion?: string;
            } | null;
          };
        };
      };
      /** @description Malformed request */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
      /** @description No melody with this id */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
      /** @description Not a readable melody, or longer than 60 s */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
      /** @description Too many renders from this client */
      429: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
      /** @description Rendering is unavailable */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
    };
  };
  RendersController_lookup_v1: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json':
          | {
              /** @enum {string} */
              voice: 'professional' | 'open' | 'cup' | 'harmon';
              /** @enum {string} */
              variant?: 'default' | 'longer' | 'larger' | 'larger-longer';
              melody: string;
            }
          | {
              /** @enum {string} */
              voice: 'professional' | 'open' | 'cup' | 'harmon';
              /** @enum {string} */
              variant?: 'default' | 'longer' | 'larger' | 'larger-longer';
              /** Format: base64 */
              midiBase64: string;
            };
      };
    };
    responses: {
      /** @description The kept render of the melody, with its curves; null if none is kept */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            render: {
              curves: {
                /** @enum {number} */
                frameRate: 250;
                f0Hz: number[];
                loudnessDb: number[];
              };
              notesMoved: number;
              notesClamped: number;
              job: {
                id: string;
                /** @enum {string} */
                status: 'queued' | 'starting' | 'running' | 'completed' | 'failed';
                elapsedSeconds: number;
                error?: string;
                modelVersion?: string;
              } | null;
            } | null;
          };
        };
      };
      /** @description Malformed request */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
      /** @description No melody with this id */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
      /** @description Not a readable melody, or longer than 60 s */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
      /** @description Rendering is unavailable */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
    };
  };
  RendersController_kept_v1: {
    parameters: {
      query: {
        voice: 'professional' | 'open' | 'cup' | 'harmon';
        variant?: 'default' | 'longer' | 'larger' | 'larger-longer';
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The library melodies whose render in the voice and variant is kept */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            melodies: string[];
          };
        };
      };
      /** @description Malformed request */
      400: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
      /** @description The record of kept renders is unavailable */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
    };
  };
  RendersController_status_v1: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The render’s progress */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            id: string;
            /** @enum {string} */
            status: 'queued' | 'starting' | 'running' | 'completed' | 'failed';
            elapsedSeconds: number;
            error?: string;
            modelVersion?: string;
          };
        };
      };
      /** @description No such render */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
      /** @description Rendering is unavailable */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
    };
  };
  RendersController_audio_v1: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description The rendered audio, 48 kHz FLAC */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description No audio for this render yet */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'audio/flac': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
      /** @description Rendering is unavailable */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'audio/flac': {
            statusCode: number;
            message: string | string[];
            error?: string;
          };
        };
      };
    };
  };
  VoicesController_list_v1: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': {
            voices: {
              /** @enum {string} */
              id: 'professional' | 'open' | 'cup' | 'harmon';
              name: string;
              /** @enum {string} */
              model: 'professional' | 'mine';
              modelVersion: string | null;
              variants: {
                /** @enum {string} */
                id: 'default' | 'longer' | 'larger' | 'larger-longer';
                modelVersion: string;
              }[];
            }[];
          };
        };
      };
    };
  };
}
