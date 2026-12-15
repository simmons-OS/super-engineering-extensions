// Saved Apple Music stations. Music's AppleScript dictionary can't list or
// play radio stations, so the user pastes a station's share link and we open
// it with `open music://...`, which hands it to Music.app.

import { storage } from "sc";

export type Station = { name: string; url: string };

const STORAGE_KEY = "stations";

// https://music.apple.com/<country>/station/<slug>/<id>, also as music:// or
// itmss://. The link ends up as an argument to `open`, so only station links
// pass, and the URL we keep is rebuilt from the captured parts.
const STATION_LINK = /^(?:https|music|itmss):\/\/music\.apple\.com\/([a-z]{2})\/station\/([a-z0-9-]+)\/(ra\.[A-Za-z0-9._-]+)/;

/** A station from a pasted share link, or null when it isn't one. */
export function parseStationLink(raw: string): Station | null {
  const match = raw.trim().match(STATION_LINK);
  if (!match) return null;
  const [, country, slug, id] = match;
  return { name: titleFromSlug(slug), url: `https://music.apple.com/${country}/station/${slug}/${id}` };
}

/** The music:// form of a saved station link, or null if it doesn't validate. */
export function musicAppUrl(station: Station): string | null {
  const parsed = parseStationLink(station.url);
  return parsed ? parsed.url.replace(/^https:/, "music:") : null;
}

/** "chill-mix" becomes "Chill Mix". The link carries no display name. */
function titleFromSlug(slug: string): string {
  return slug.split("-").filter(Boolean).map((word) => word[0].toUpperCase() + word.slice(1)).join(" ");
}

export async function loadStations(): Promise<Station[]> {
  try {
    return (await storage.get(STORAGE_KEY)) || [];
  } catch {
    return [];
  }
}

export function saveStations(stations: Station[]): Promise<void> {
  return storage.set(STORAGE_KEY, stations);
}
