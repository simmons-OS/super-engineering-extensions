// The bridge to Music.app. Everything goes through /usr/bin/osascript, which
// is why the extension needs the `exec` permission: the app has no command
// for controlling other apps. macOS asks once whether super.engineering may
// control Music; error -1743 means the user said no.
//
// Rules for the scripts below:
// - Anything that comes from the user or from Music (names, ids, search
//   text) goes in as argv, never spliced into script text.
// - Fields are joined with US (\u001f) and records with RS (\u001e). Neither
//   appears in track metadata, so names with commas or quotes survive.
// - Every exec passes cwd "/": a sidebar view has no worktree, so exec has no
//   default working directory and rejects without one.

import { exec } from "sc";
import { clamp, parseNumber } from "./format.ts";

const OSASCRIPT = "/usr/bin/osascript";
const OSA_TIMEOUT_MS = 8000;
const FIELD_SEP = "\u001f";
const RECORD_SEP = "\u001e";

/** How many library matches a search returns. */
export const SEARCH_LIMIT = 60;
/** How many tracks of the current playlist "Up Next" shows. */
const UP_NEXT_COUNT = 5;

export type Track = { id: string; name: string; artist: string; album: string; duration: number; favorited: boolean };
export type QueuedTrack = { index: number; name: string; artist: string };
export type Playlist = { id: string; name: string; smart: boolean; duration: number };
export type SearchResult = { id: string; name: string; artist: string; album: string };
export type Speaker = { name: string; selected: boolean; available: boolean };

export type PlayerState =
  | { kind: "closed" }
  | { kind: "error"; message: string }
  | {
      kind: "ok" | "idle"; // idle: Music is open but has no current track
      playing: boolean;
      volume: number;
      shuffle: boolean;
      repeat: string; // "off", "one", or "all"
      track: Track | null;
      position: number;
    };

// Which volume the bar means. Through the Mac's own speakers, the volume
// people change (keyboard keys, Control Center) is the system's, so that is the
// one to show and set. With any AirPlay speaker selected, Music's own volume
// drives those speakers, so it is the one that matters. Defines useSystem.
const VOLUME_TARGET = [
  `set useSystem to true`,
  `tell application "Music"`,
  `  try`,
  `    repeat with k in (get kind of (AirPlay devices whose selected is true))`,
  `      if (k as string) is not "computer" then set useSystem to false`,
  `    end repeat`,
  `  end try`,
  `end tell`,
  `if useSystem then`,
  `  try`,
  `    if (output volume of (get volume settings)) is missing value then set useSystem to false`,
  `  on error`,
  `    set useSystem to false`,
  `  end try`,
  `end if`,
];

// One round trip returns everything the Now tab draws. Checks "is running"
// first so polling never launches Music by itself.
const STATE_SCRIPT = [
  `set sep to character id 31`,
  `if application "Music" is not running then return "closed"`,
  ...VOLUME_TARGET,
  `if useSystem then`,
  `  set vol to (output volume of (get volume settings)) as string`,
  `else`,
  `  tell application "Music" to set vol to sound volume as string`,
  `end if`,
  `tell application "Music"`,
  `  set ps to player state as string`,
  `  set sh to shuffle enabled as string`,
  `  set rp to song repeat as string`,
  `  try`,
  `    set t to current track`,
  `    set nm to name of t`,
  `    set ar to artist of t`,
  `    set al to album of t`,
  `    set du to duration of t as string`,
  `    set pid to persistent ID of t`,
  `    set pos to player position as string`,
  `    set fv to "false"`,
  `    try`,
  `      set fv to favorited of t as string`,
  `    end try`,
  `  on error`,
  `    return "idle" & sep & ps & sep & vol & sep & sh & sep & rp`,
  `  end try`,
  `end tell`,
  `return "ok" & sep & ps & sep & vol & sep & sh & sep & rp & sep & nm & sep & ar & sep & al & sep & du & sep & pid & sep & pos & sep & fv`,
];

// argv: base path without extension. Returns the cover's path: the cached
// file if one exists, otherwise the current track's artwork written to
// <base>.png or <base>.jpg. Returns "" when the track has no artwork.
const ARTWORK_SCRIPT = [
  `on run argv`,
  `  set base to item 1 of argv`,
  `  repeat with ext in {".png", ".jpg"}`,
  `    set p to base & (contents of ext)`,
  `    try`,
  `      POSIX file p as alias`,
  `      return p`,
  `    end try`,
  `  end repeat`,
  `  try`,
  `    tell application "Music"`,
  `      set t to current track`,
  `      if (count of artworks of t) = 0 then return ""`,
  `      set a to artwork 1 of t`,
  `      set d to raw data of a`,
  `      set fmt to (format of a) as string`,
  `    end tell`,
  `  on error`,
  `    return ""`,
  `  end try`,
  `  if fmt contains "PNG" then`,
  `    set p to base & ".png"`,
  `  else`,
  `    set p to base & ".jpg"`,
  `  end if`,
  `  set fh to open for access (POSIX file p) with write permission`,
  `  set eof fh to 0`,
  `  write d to fh`,
  `  close access fh`,
  `  return p`,
  `end run`,
];

// argv: how many tracks. Music exposes no real Up Next queue, so this is the
// next few tracks of the current playlist. Output: the playlist name, then
// one record per track.
const UP_NEXT_SCRIPT = [
  `on run argv`,
  `  set howMany to (item 1 of argv) as integer`,
  `  set sep to character id 31`,
  `  set rs to character id 30`,
  `  tell application "Music"`,
  `    try`,
  `      set pl to current playlist`,
  `      set out to name of pl`,
  `      set i to index of current track`,
  `      set n to count of tracks of pl`,
  `    on error`,
  `      return ""`,
  `    end try`,
  `    repeat with j from (i + 1) to (i + howMany)`,
  `      if j > n then exit repeat`,
  `      set t to track j of pl`,
  `      set out to out & rs & (j as string) & sep & (name of t) & sep & (artist of t)`,
  `    end repeat`,
  `  end tell`,
  `  return out`,
  `end run`,
];

const PLAYLISTS_SCRIPT = [
  `set sep to character id 31`,
  `set rs to character id 30`,
  `tell application "Music"`,
  `  set pls to (every user playlist whose special kind is none)`,
  `  set out to ""`,
  `  repeat with pl in pls`,
  `    set out to out & rs & (persistent ID of pl) & sep & (name of pl) & sep & (smart of pl as string) & sep & (duration of pl as string)`,
  `  end repeat`,
  `end tell`,
  `return out`,
];

// argv: query, limit.
const SEARCH_SCRIPT = [
  `on run argv`,
  `  set q to item 1 of argv`,
  `  set maxCount to (item 2 of argv) as integer`,
  `  set sep to character id 31`,
  `  set rs to character id 30`,
  `  tell application "Music"`,
  `    set res to search library playlist 1 for q`,
  `    set n to count of res`,
  `    if n > maxCount then set n to maxCount`,
  `    set out to ""`,
  `    repeat with k from 1 to n`,
  `      set t to item k of res`,
  `      set out to out & rs & (persistent ID of t) & sep & (name of t) & sep & (artist of t) & sep & (album of t)`,
  `    end repeat`,
  `  end tell`,
  `  return out`,
  `end run`,
];

const SPEAKERS_SCRIPT = [
  `set sep to character id 31`,
  `set rs to character id 30`,
  `tell application "Music"`,
  `  set out to ""`,
  `  repeat with d in AirPlay devices`,
  `    set out to out & rs & (name of d) & sep & (selected of d as string) & sep & (available of d as string)`,
  `  end repeat`,
  `end tell`,
  `return out`,
];

const PLAY_PLAYLIST_SCRIPT = [
  `on run argv`,
  `  tell application "Music" to play (first user playlist whose persistent ID is (item 1 of argv))`,
  `end run`,
];

const PLAY_TRACK_SCRIPT = [
  `on run argv`,
  `  tell application "Music" to play (first track of library playlist 1 whose persistent ID is (item 1 of argv))`,
  `end run`,
];

const PLAY_PLAYLIST_INDEX_SCRIPT = [
  `on run argv`,
  `  tell application "Music" to play track ((item 1 of argv) as integer) of current playlist`,
  `end run`,
];

const SET_VOLUME_SCRIPT = [
  `on run argv`,
  `  set level to (item 1 of argv) as integer`,
  ...VOLUME_TARGET.map((line) => `  ${line}`),
  `  if useSystem then`,
  `    set volume output volume level`,
  `  else`,
  `    tell application "Music" to set sound volume to level`,
  `  end if`,
  `end run`,
];

// argv: the device name, then "true" to select it or "false" to deselect it.
const SET_SPEAKER_SCRIPT = [
  `on run argv`,
  `  tell application "Music" to set selected of AirPlay device (item 1 of argv) to ((item 2 of argv) is "true")`,
  `end run`,
];

// Music sometimes ignores `next track` (seen after switching from a radio
// station to a playlist). When the track doesn't change, play the next track
// of the current playlist by its index instead. Shuffle has no knowable next
// track, so it gets no fallback.
const NEXT_SCRIPT = [
  `tell application "Music"`,
  `  set prevId to ""`,
  `  try`,
  `    set prevId to persistent ID of current track`,
  `  end try`,
  `  next track`,
  `  if prevId is "" or shuffle enabled then return`,
  `  delay 0.4`,
  `  try`,
  `    if persistent ID of current track is prevId then`,
  `      set i to index of current track`,
  `      if i < (count of tracks of current playlist) then play track (i + 1) of current playlist`,
  `    end if`,
  `  end try`,
  `end tell`,
];

// Commands shared by the view's controls and the palette commands.
const ACTIONS: Record<string, string | string[]> = {
  "play-pause": `tell application "Music" to playpause`,
  next: NEXT_SCRIPT,
  previous: `tell application "Music" to back track`,
  favorite: `tell application "Music" to set favorited of current track to not (favorited of current track)`,
  shuffle: `tell application "Music" to set shuffle enabled to not shuffle enabled`,
  "repeat-off": `tell application "Music" to set song repeat to off`,
  "repeat-all": `tell application "Music" to set song repeat to all`,
  "repeat-one": `tell application "Music" to set song repeat to one`,
};

export type Action =
  | "play-pause" | "next" | "previous" | "favorite"
  | "shuffle" | "repeat-off" | "repeat-all" | "repeat-one";

export function isAction(id: string): id is Action {
  return Object.prototype.hasOwnProperty.call(ACTIONS, id);
}

// ---------------------------------------------------------------------------
// Running scripts

function osascript(lines: string[], args: string[] = []) {
  const argv: string[] = [];
  for (const line of lines) argv.push("-e", line);
  return exec(OSASCRIPT, [...argv, ...args], { cwd: "/", timeoutMs: OSA_TIMEOUT_MS });
}

/** Runs a script for its effect; logs a failure instead of throwing on it. */
async function command(label: string, lines: string[], args: string[] = []): Promise<void> {
  const result = await osascript(lines, args);
  if (result.code !== 0) console.log(`${label} failed:`, result.stderr.trim());
}

/** Runs a script for its output; logs a failure and returns "". */
async function query(label: string, lines: string[], args: string[] = []): Promise<string> {
  const result = await osascript(lines, args);
  if (result.code === 0) return result.stdout;
  console.log(`${label} failed:`, result.stderr.trim());
  return "";
}

/** Splits RS/US output into the text before the first record and the records' fields. */
function parseRecords(output: string): { head: string; rows: string[][] } {
  const [head, ...records] = output.replace(/\n$/, "").split(RECORD_SEP);
  return { head, rows: records.filter(Boolean).map((record) => record.split(FIELD_SEP)) };
}

// ---------------------------------------------------------------------------
// Reading

export async function readPlayerState(): Promise<PlayerState> {
  try {
    const result = await osascript(STATE_SCRIPT);
    if (result.code !== 0) {
      const denied = /-1743|not authori[sz]ed/i.test(result.stderr);
      return {
        kind: "error",
        message: denied
          ? "super.engineering isn't allowed to control Music. Allow it in System Settings → Privacy & Security → Automation."
          : result.stderr.trim() || "osascript failed",
      };
    }
    const f = result.stdout.replace(/\n$/, "").split(FIELD_SEP);
    if (f[0] === "closed") return { kind: "closed" };
    const hasTrack = f[0] === "ok";
    return {
      kind: hasTrack ? "ok" : "idle",
      playing: f[1] === "playing",
      volume: Math.round(parseNumber(f[2])),
      shuffle: f[3] === "true",
      repeat: f[4] || "off",
      track: hasTrack
        ? { name: f[5], artist: f[6], album: f[7], duration: parseNumber(f[8]), id: f[9], favorited: f[11] === "true" }
        : null,
      position: hasTrack ? parseNumber(f[10]) : 0,
    };
  } catch (error) {
    return { kind: "error", message: String(error) };
  }
}

export async function readUpNext(): Promise<{ playlist: string; tracks: QueuedTrack[] }> {
  const result = await osascript(UP_NEXT_SCRIPT, [String(UP_NEXT_COUNT)]);
  const { head, rows } = parseRecords(result.code === 0 ? result.stdout : "");
  const tracks = rows
    .map(([index, name, artist]) => ({ index: parseInt(index, 10), name, artist }))
    .filter((track) => track.index > 0);
  return { playlist: head || "", tracks };
}

export async function listPlaylists(): Promise<Playlist[]> {
  const { rows } = parseRecords(await query("playlists", PLAYLISTS_SCRIPT));
  return rows.map(([id, name, smart, duration]) => ({ id, name, smart: smart === "true", duration: parseNumber(duration) }));
}

export async function searchLibrary(text: string): Promise<SearchResult[]> {
  const { rows } = parseRecords(await query("search", SEARCH_SCRIPT, [text, String(SEARCH_LIMIT)]));
  return rows.map(([id, name, artist, album]) => ({ id, name, artist, album }));
}

/** AirPlay outputs, or null if Music didn't answer (keep the last list). */
export async function listSpeakers(): Promise<Speaker[] | null> {
  const result = await osascript(SPEAKERS_SCRIPT);
  if (result.code !== 0) return null;
  return parseRecords(result.stdout).rows.map(([name, selected, available]) => ({
    name,
    selected: selected === "true",
    available: available === "true",
  }));
}

// ---------------------------------------------------------------------------
// Artwork
//
// image() only loads files inside the extension folder (and rejects symlinks
// that lead out of it), so covers must be written there. Any write in the
// folder reloads the extension, except writes inside dot-folders, so covers
// go in `.art/`.

/**
 * Creates the cover cache and returns its absolute path, or "" on failure.
 * The SDK doesn't tell an extension where its folder is, so this assumes the
 * global install location, ~/.super.engineering/extensions/music. Installed
 * anywhere else, the view works but shows no covers.
 */
export async function prepareArtCache(): Promise<string> {
  const result = await exec(
    "/bin/sh",
    ["-c", 'dir="$HOME/.super.engineering/extensions/music/.art" && mkdir -p "$dir" && printf %s "$dir"'],
    { cwd: "/" },
  );
  return result.code === 0 ? result.stdout : "";
}

/**
 * The current track's cover as a path relative to the extension folder, plus
 * its height/width ratio so the frame can take its final shape before the
 * image draws. Removes every other cached cover. Null when there is none.
 */
export async function loadArtwork(cacheDir: string, trackId: string): Promise<{ file: string; aspect: number } | null> {
  // Persistent IDs are hex; anything else would not make a safe file name.
  if (!/^[0-9A-Fa-f]+$/.test(trackId)) return null;
  const result = await osascript(ARTWORK_SCRIPT, [`${cacheDir}/${trackId}`]);
  const name = result.code === 0 ? result.stdout.trim().split("/").pop() || "" : "";
  if (!name) return null;
  const size = await exec(
    "/bin/sh",
    [
      "-c",
      'sips -g pixelWidth -g pixelHeight "$0/$1" | awk \'/pixelWidth/{w=$2}/pixelHeight/{h=$2}END{print w" "h}\'; find "$0" -type f ! -name "$1" -delete',
      cacheDir,
      name,
    ],
    { cwd: "/" },
  );
  const [width, height] = size.stdout.trim().split(" ").map(Number);
  return { file: `.art/${name}`, aspect: width > 0 && height > 0 ? height / width : 1 };
}

// ---------------------------------------------------------------------------
// Commands

export function runAction(action: Action): Promise<void> {
  const script = ACTIONS[action];
  return command(action, Array.isArray(script) ? script : [script]);
}

export function playPlaylist(id: string): Promise<void> {
  return command("play playlist", PLAY_PLAYLIST_SCRIPT, [id]);
}

export function playTrack(id: string): Promise<void> {
  return command("play track", PLAY_TRACK_SCRIPT, [id]);
}

/** Plays the track at `index` (1-based) of the current playlist. */
export function playPlaylistIndex(index: number): Promise<void> {
  return command("play index", PLAY_PLAYLIST_INDEX_SCRIPT, [String(index)]);
}

export function setVolume(level: number): Promise<void> {
  return command("volume", SET_VOLUME_SCRIPT, [String(clamp(Math.round(level), 0, 100))]);
}

/** Music refuses to deselect the last selected output; it just stays on. */
export function setSpeaker(name: string, selected: boolean): Promise<void> {
  return command("airplay", SET_SPEAKER_SCRIPT, [name, String(selected)]);
}

export async function openInMusic(url: string): Promise<void> {
  const result = await exec("/usr/bin/open", [url], { cwd: "/" });
  if (result.code !== 0) console.log("open station failed:", result.stderr.trim());
}

export async function launchMusic(): Promise<void> {
  await exec("/usr/bin/open", ["-a", "Music"], { cwd: "/" });
}
