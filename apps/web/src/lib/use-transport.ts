'use client';

import { createContext, use, useEffect, useState, useSyncExternalStore } from 'react';

import type { Transport, TransportState } from './transport';

export const TransportContext = createContext<Transport | null>(null);

export function useTransport(): Transport {
  const transport = use(TransportContext);
  if (!transport) throw new Error('useTransport needs a TransportContext provider');
  return transport;
}

const STOPPED: TransportState = { playing: false, loaded: false, duration: 0 };

export function useTransportState(): TransportState {
  const transport = useTransport();
  return useSyncExternalStore(transport.subscribe, transport.getState, () => STOPPED);
}

/** The playhead in seconds, redrawn every frame while playing. */
export function usePosition(): number {
  const transport = useTransport();
  const state = useTransportState();
  const [position, setPosition] = useState(0);

  useEffect(() => {
    setPosition(transport.position());
    if (!state.playing) return;
    let frame = requestAnimationFrame(function tick() {
      setPosition(transport.position());
      frame = requestAnimationFrame(tick);
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [transport, state]);

  return position;
}

/** Minutes and seconds, as a player shows them. */
export function formatTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(whole / 60))}:${String(whole % 60).padStart(2, '0')}`;
}
