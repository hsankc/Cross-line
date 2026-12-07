import { CROSSLINE_PROGRAM_ADDRESS } from '../../client/src/index';

const params = new URLSearchParams(window.location.search);
export const preview = params.get('mock') === '1';
export const cluster = params.get('cluster') === 'localnet' ? 'localnet' : 'devnet';
export const rpcUrl = cluster === 'localnet' ? 'http://127.0.0.1:8899' : 'https://api.devnet.solana.com';
export const programAddress = CROSSLINE_PROGRAM_ADDRESS;

/**
 * Stable link to share the Blink: this app's /#/blink page. The worker's own address changes
 * when its tunnel restarts (see useBlinkBase in media.ts); the page always finds the current one.
 */
export const blinkPageUrl = () => `${window.location.origin}${window.location.pathname}#/blink`;

export function explorerLink(type: 'address' | 'tx', value: string) {
  const query = cluster === 'localnet'
    ? new URLSearchParams({ cluster: 'custom', customUrl: rpcUrl })
    : new URLSearchParams({ cluster });
  return `https://explorer.solana.com/${type}/${value}?${query}`;
}
