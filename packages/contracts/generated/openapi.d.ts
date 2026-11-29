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
              melody: string;
            }
          | {
              /** @enum {string} */
              voice: 'professional' | 'open' | 'cup' | 'harmon';
              /** Format: base64 */
              midiBase64: string;
            };
      };
    };
    responses: {
      /** @description The curves for the model */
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
            }[];
          };
        };
      };
    };
  };
}
