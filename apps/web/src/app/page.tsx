import { Suspense } from 'react';

import { Studio } from '../components/studio';

export default function Home() {
  return (
    <main className="mx-auto max-w-6xl px-4 pt-6 pb-28 sm:px-6 lg:pb-12">
      <div className="mb-6 max-w-2xl">
        <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
          Hear a melody on a modelled trombone
        </h1>
        <p className="mt-2 text-ink-muted">
          Pick a melody, then switch between a plain tone, a sampled trombone and the trained models
          to hear what the models add, especially on slides.
        </p>
      </div>
      {/* The studio keeps its choices in the address, which is only known in the browser. */}
      <Suspense>
        <Studio />
      </Suspense>
    </main>
  );
}
