// Music: an Apple Music player for super.engineering's right sidebar.
//
// This file holds the view's state and lifecycle. music.ts talks to
// Music.app, stations.ts keeps saved stations, and the *-tab.ts files draw
// each tab.

import { View, v_flex, h_flex, segmented } from "sc";
import {
  type Action, type Playlist, type QueuedTrack, type SearchResult, type Speaker, type Track,
  isAction, launchMusic, listPlaylists, listSpeakers, loadArtwork, openInMusic, playPlaylist,
  playPlaylistIndex, playTrack, prepareArtCache, readPlayerState, readUpNext, runAction,
  searchLibrary, setSpeaker, setVolume,
} from "./music.ts";
import { type Station, loadStations, musicAppUrl, parseStationLink, saveStations } from "./stations.ts";
import { nowTab } from "./now-tab.ts";
import { playlistsTab } from "./playlists-tab.ts";
import { searchTab } from "./search-tab.ts";

// Music is polled every POLL_EVERY ticks; between polls the position
// advances locally so the clock still moves every second. When Music is
// closed or unreachable, polling slows down.
const TICK_MS = 1000;
const POLL_EVERY = 2;
// How many polls in a row may come back without a cover before we stop asking.
const ART_RETRIES = 8;
const POLL_EVERY_WHEN_DOWN = 5;
const SPEAKERS_EVERY = 30;

type Status = "loading" | "closed" | "idle" | "ok" | "error";
type Tab = "now" | "playlists" | "search";

/** Palette commands. They talk to Music directly, so they work without the view open. */
export function onCommand(id: string) {
  if (isAction(id)) return runAction(id);
}

export default class MusicView extends View {
  // Player state, refreshed by poll().
  status: Status = "loading";
  errorMessage = "";
  playing = false;
  volume = 0;
  shuffle = false;
  repeat = "off";
  track: Track | null = null;
  position = 0;

  // Cover art. artTrackId changes as soon as a new track is seen; artFile
  // keeps the previous cover until the new one is ready, so skipping swaps
  // covers in place instead of flashing the placeholder.
  artCacheDir = "";
  artTrackId = "";
  artRetryTrack = ""; // the track artRetries counts for
  artRetries = 0;
  artFile = ""; // relative to the extension folder, for image()
  artAspect = 1; // height / width

  upNext: QueuedTrack[] = [];
  upNextPlaylist = "";
  upNextKey = ""; // track id and shuffle state the list was built for
  speakers: Speaker[] = [];

  tab: Tab = "now";
  playlists: Playlist[] | null = null; // null until loaded
  playlistFilter = "";
  playlistSelection = -1;
  query = "";
  searchedFor = ""; // the query `results` belong to
  searching = false;
  results: SearchResult[] = [];
  resultSelection = -1;
  stations: Station[] = [];
  stationDraft = "";
  stationError = "";

  polling = false;
  ticks = 0;

  async init() {
    this.artCacheDir = await prepareArtCache().catch(() => "");
    this.stations = await loadStations();
    await this.poll();
    this.refreshSpeakers();
    // View timers pause on their own while the sidebar page is hidden.
    this.setInterval(() => this.tick(), TICK_MS);
  }

  tick() {
    this.ticks++;
    if (this.ticks % SPEAKERS_EVERY === 0 && this.status === "ok") this.refreshSpeakers();
    const down = this.status === "closed" || this.status === "error";
    if (this.ticks % (down ? POLL_EVERY_WHEN_DOWN : POLL_EVERY) === 0) {
      this.poll();
    } else if (this.playing && this.track) {
      this.position = Math.min(this.position + 1, this.track.duration);
      this.notify();
    }
  }

  /** Music answered with a player state (it may still have no track). */
  connected() {
    return this.status === "ok" || this.status === "idle";
  }

  async poll() {
    if (this.polling) return;
    this.polling = true;
    try {
      const state = await readPlayerState();
      if (state.kind === "error") {
        this.status = "error";
        this.errorMessage = state.message;
        return;
      }
      if (state.kind === "closed") {
        this.status = "closed";
        this.track = null;
        this.playing = false;
        return;
      }
      this.status = state.kind;
      this.playing = state.playing;
      this.volume = state.volume;
      this.shuffle = state.shuffle;
      this.repeat = state.repeat;
      this.track = state.track;
      if (state.track) {
        this.position = state.position;
        if (state.track.id !== this.artTrackId) this.refreshArtwork(state.track.id);
        const upNextKey = `${state.track.id}|${state.shuffle}`;
        if (upNextKey !== this.upNextKey) this.refreshUpNext(upNextKey);
      }
    } finally {
      this.polling = false;
      this.notify();
    }
  }

  async refreshArtwork(trackId: string) {
    if (trackId !== this.artRetryTrack) {
      this.artRetryTrack = trackId;
      this.artRetries = 0;
    }
    this.artTrackId = trackId;
    if (!this.artCacheDir) return;
    let art: { file: string; aspect: number } | null = null;
    try {
      art = await loadArtwork(this.artCacheDir, trackId);
    } catch {
      // Treated like a missing cover below.
    }
    if (this.artTrackId !== trackId) return; // the track changed meanwhile
    this.artFile = art ? art.file : "";
    if (art) this.artAspect = art.aspect;
    // Streamed tracks (radio especially) often have no cover for their first
    // moments. Forget the track so the next few polls ask again.
    if (!art && this.artRetries < ART_RETRIES) {
      this.artRetries++;
      this.artTrackId = "";
    }
    this.notify();
  }

  async refreshUpNext(key: string) {
    this.upNextKey = key;
    if (this.shuffle) {
      this.upNext = [];
      this.upNextPlaylist = "";
      return;
    }
    try {
      const { playlist, tracks } = await readUpNext();
      if (this.upNextKey !== key) return;
      this.upNextPlaylist = playlist;
      this.upNext = tracks;
    } catch {
      this.upNext = [];
    }
    this.notify();
  }

  async refreshSpeakers() {
    try {
      const speakers = await listSpeakers();
      if (speakers) {
        this.speakers = speakers;
        this.notify();
      }
    } catch {
      // The AirPlay picker is optional; keep the last list.
    }
  }

  async reloadPlaylists() {
    this.playlists = null;
    this.notify(); // show the spinner now, not when the load finishes
    try {
      this.playlists = await listPlaylists();
    } catch (error) {
      console.log("playlists failed:", String(error));
      this.playlists = [];
    }
    this.notify();
  }

  // ---- Actions. Each one re-polls afterwards so the view shows Music's real state.

  async act(action: Action) {
    // Flip these right away so the click feels instant; the poll confirms.
    if (action === "play-pause") this.playing = !this.playing;
    if (action === "favorite" && this.track) this.track.favorited = !this.track.favorited;
    await runAction(action);
    await this.poll();
  }

  async changeVolume(level: number) {
    level = Math.max(0, Math.min(100, Math.round(level)));
    this.volume = level;
    await setVolume(level);
    await this.poll();
  }

  async playPlaylist(id: string) {
    await playPlaylist(id);
    await this.poll();
  }

  async playTrack(id: string) {
    await playTrack(id);
    await this.poll();
  }

  async playFromPlaylist(index: number) {
    await playPlaylistIndex(index);
    await this.poll();
  }

  async toggleSpeaker(speaker: Speaker) {
    await setSpeaker(speaker.name, !speaker.selected);
    await this.refreshSpeakers();
  }

  async openMusic() {
    await launchMusic();
    this.setTimeout(() => this.poll(), 1500);
  }

  async search(text: string) {
    const trimmed = text.trim();
    if (!trimmed) return;
    this.searching = true;
    this.searchedFor = trimmed;
    this.notify();
    try {
      const results = await searchLibrary(trimmed);
      if (this.searchedFor === trimmed) {
        this.results = results;
        this.resultSelection = -1;
      }
    } catch (error) {
      console.log("search failed:", String(error));
    }
    this.searching = false;
    this.notify();
  }

  async addStation(raw: string) {
    const station = parseStationLink(raw);
    if (!station) {
      this.stationError = "Paste a station link from Music: Share → Copy Link.";
      return;
    }
    if (!this.stations.some((saved) => saved.url === station.url)) {
      this.stations = [...this.stations, station];
      await saveStations(this.stations);
    }
    this.stationDraft = "";
    this.stationError = "";
  }

  async removeStation(url: string) {
    this.stations = this.stations.filter((station) => station.url !== url);
    await saveStations(this.stations);
  }

  async openStation(station: Station) {
    const url = musicAppUrl(station);
    if (!url) return;
    await openInMusic(url);
    this.setTimeout(() => this.poll(), 2000);
  }

  // ---- Drawing

  render() {
    // Until Music answers, the status message fills the view without tabs.
    if (!this.connected()) return nowTab(this);
    const body = this.tab === "playlists" ? playlistsTab(this) : this.tab === "search" ? searchTab(this) : nowTab(this);
    return v_flex().size_full()
      .child(
        h_flex().justify_center().px(12).pt(12).child(
          segmented([
            { value: "now", label: "Now", icon: "music" },
            { value: "playlists", label: "Playlists" },
            { value: "search", label: "Search" },
          ]).id("tabs").value(this.tab).on_change(({ value }) => {
            this.tab = value as Tab;
            if (this.tab === "playlists" && this.playlists === null) this.reloadPlaylists();
          })
        )
      )
      .child(body);
  }
}
