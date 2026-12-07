import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { blinkActionUrl } from './config';
import { useBlinkBase } from './media';
import { useT } from './prefs';

/** Stable link to the live Blink (/#/blink): forwards to dial.to with the worker's current address. */
export function BlinkLink() {
  const t = useT();
  const { base, isLoading } = useBlinkBase();
  useEffect(() => {
    if (base) window.location.replace(blinkActionUrl(base));
  }, [base]);
  return (
    <section className="panel empty">
      <h1>{t('blink.title')}</h1>
      <p className="muted">{base || isLoading ? t('blink.opening') : t('blink.offline')}</p>
      {!base && !isLoading && <Link className="text-link" to="/live">{t('blink.playHere')}</Link>}
    </section>
  );
}
