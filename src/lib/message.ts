/**
 * Builds the reveal link and the message the organiser sends to each person.
 */
import { REVEAL_PATH } from './routes.ts';

/**
 * Which origin reveal links use: the build-time site URL when there is one,
 * otherwise the page's own origin (local development).
 */
export function revealOrigin(siteUrl: string, locationOrigin: string): string {
  return siteUrl || locationOrigin;
}

/** https://example.com + ticket -> https://example.com/r#<ticket> */
export function buildRevealLink(origin: string, ticket: string): string {
  return `${origin.replace(/\/+$/, '')}${REVEAL_PATH}#${ticket}`;
}

export interface MessageParts {
  /** Group name; '' leaves the " · <group>" part off. */
  group: string;
  /** The recipient of this message (the giver). */
  name: string;
  link: string;
}

/**
 * 🎅 Secret Santa · <group>
 * Hi <name>! Tap to see who you're buying for:
 * <link>
 *
 * Keep it secret 🤫
 */
export function buildMessage({ group, name, link }: MessageParts): string {
  const heading = group.trim() ? `🎅 Secret Santa · ${group.trim()}` : '🎅 Secret Santa';
  return `${heading}\nHi ${name}! Tap to see who you're buying for:\n${link}\n\nKeep it secret 🤫`;
}

/**
 * Data for navigator.share. The link is only inside `text`: passing `url`
 * as well makes some apps (WhatsApp, iOS Messages) show it twice.
 */
export function buildShareData(parts: MessageParts): ShareData {
  return { text: buildMessage(parts) };
}
