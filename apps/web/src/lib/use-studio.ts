'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import type { Melody } from '@trombone-synth/contracts';

import { readAddress, writeAddress, type Address } from './address';
import type { Choice } from './choice';
import { libraryChoice, useMelodies } from './melodies';
import { Transport } from './transport';

/** The choices in the page's address, and a way to change them without fetching the page again. */
export function useAddress(): [Address, (change: Partial<Address>) => void] {
  const address = readAddress(new URLSearchParams(useSearchParams().toString()));
  const change = (update: Partial<Address>) => {
    const query = writeAddress({ ...address, ...update });
    // The browser's own history API, which Next.js follows.
    window.history.replaceState(null, '', `${window.location.pathname}${query}`);
  };
  return [address, change];
}

/** Elements where the space bar already means something. */
const TAKES_SPACE = 'input, textarea, select, button, a, [role="radio"], [role="slider"]';

const takesSpace = (target: EventTarget | null) =>
  target instanceof Element && target.closest(TAKES_SPACE) !== null;

/** A press of the space bar meant for the player, not for a focused control. */
const isPlayKey = (event: KeyboardEvent) =>
  event.key === ' ' && !event.repeat && !takesSpace(event.target);

/** One transport for the page, closed when the page goes; the space bar plays and pauses it. */
export function usePageTransport(): Transport {
  const [transport] = useState(() => new Transport());
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!isPlayKey(event)) return;
      event.preventDefault();
      transport.toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      transport.dispose();
    };
  }, [transport]);
  return transport;
}

/** Whether an element is on screen; true until it is known not to be. */
export function useInView(element: Element | null): boolean {
  const [inView, setInView] = useState(true);
  useEffect(() => {
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => {
      setInView(entry?.isIntersecting ?? true);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [element]);
  return inView;
}

/**
 * The melody chosen: an uploaded file while there is one, otherwise the library melody in the
 * address. Choosing either replaces the other.
 */
export function useChoice(address: Address, setAddress: (change: Partial<Address>) => void) {
  const [upload, setUpload] = useState<Choice>();
  const { data: melodies } = useMelodies();
  const library = upload ? undefined : melodies?.find(({ id }) => id === address.melody);
  return {
    choice: upload ?? (library && libraryChoice(library)),
    library,
    upload,
    chooseLibrary: (melody: Melody) => {
      setUpload(undefined);
      setAddress({ melody: melody.id });
    },
    chooseUpload: (chosen: Choice) => {
      setUpload(chosen);
      setAddress({ melody: undefined });
    },
  };
}
