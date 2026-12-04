/** Path of the participant reveal page. The ticket goes in the hash: /r#<ticket>. */
export const REVEAL_PATH = '/r';

export function isRevealPath(pathname: string): boolean {
  return pathname === REVEAL_PATH || pathname === `${REVEAL_PATH}/`;
}
