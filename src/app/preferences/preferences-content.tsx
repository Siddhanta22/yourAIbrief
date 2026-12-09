'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { signOut, useSession } from 'next-auth/react';
import { Callout, Spinner } from '@/components/paper/Paper';
import { OfferBox } from './OfferBox';
import { SignInGate } from './SignInGate';
import { YourBrief } from './YourBrief';
import type { Reader } from './ui';

// Your brief: one page for everything about a reader's brief. Reached from
// the account menu, or from "Manage preferences" and the offer buttons in our
// emails (whose links carry a signed email). The offer box works from the
// link alone; the rest needs this device signed in.
type Loaded = Reader | 'signed-out' | 'failed';

async function loadReader(): Promise<Loaded> {
  try {
    const res = await fetch('/api/preferences');
    if (res.status === 401) return 'signed-out';
    const data = await res.json();
    return data.success ? data.reader : 'failed';
  } catch {
    return 'failed';
  }
}

export default function PreferencesContent() {
  const params = useSearchParams();
  const { status } = useSession();
  const link = {
    email: params?.get('email') ?? '',
    sig: params?.get('sig') ?? '',
    offer: params?.get('offer') ?? '',
    topic: params?.get('topic') ?? '',
  };
  const hasOffer = !!(link.email && link.sig && link.offer);

  const [reader, setReader] = useState<Reader | null>(null);
  const [version, setVersion] = useState(0); // bumped on each load, so the page starts from fresh data
  const [error, setError] = useState('');
  const [offerTaken, setOfferTaken] = useState(false);

  // The session ended while the page was open (or the account is gone): sign
  // this device out, so the gate shows and signing in again loads afresh.
  const lostSession = useCallback(() => void signOut({ redirect: false }), []);

  const apply = useCallback(
    (got: Loaded) => {
      if (got === 'signed-out') return lostSession();
      if (got === 'failed') return setError('We couldn’t load your brief. Check your connection and refresh the page.');
      setError('');
      setReader(got);
      setVersion((v) => v + 1);
    },
    [lostSession]
  );

  useEffect(() => {
    if (status !== 'authenticated') return;
    let live = true;
    loadReader().then((got) => live && apply(got));
    return () => {
      live = false;
    };
  }, [status, apply]);
  const signedOut = status === 'unauthenticated';

  // An offer is for the address its link was signed for; the signed-in
  // reader's settings only count when that's them.
  const linkIsReader = !!reader && reader.email.toLowerCase() === link.email.toLowerCase();

  // After signing in, back here, with the offer still waiting if it wasn't taken.
  const next = offerTaken || !hasOffer ? '/preferences' : `/preferences?${params?.toString() ?? ''}`;

  const offer = hasOffer && (
    <div className="mb-10">
      <OfferBox
        link={link}
        reader={linkIsReader ? reader : null}
        forSomeoneElse={!!reader && !linkIsReader}
        onDone={() => {
          setOfferTaken(true);
          if (linkIsReader) loadReader().then(apply);
        }}
      />
    </div>
  );

  if (signedOut) {
    return (
      <main className="bg-paper text-ink min-h-[70vh] px-5 py-14 sm:py-20">
        <div className="max-w-xl mx-auto">
          {offer}
          <div className={hasOffer ? '' : 'border-t-[3px] border-ink pt-8'}>
            <SignInGate email={link.email || null} next={next} quiet={hasOffer && !offerTaken} />
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="bg-paper text-ink min-h-[70vh]">
      <div className="max-w-[760px] mx-auto px-5 sm:px-8 pt-10 sm:pt-12 pb-20">
        {offer}
        {error ? (
          <Callout tone="error">{error}</Callout>
        ) : reader ? (
          <YourBrief key={version} initial={reader} onSignedOut={lostSession} />
        ) : (
          <Spinner label="Loading your brief…" />
        )}
      </div>
    </main>
  );
}
