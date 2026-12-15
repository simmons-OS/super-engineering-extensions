# Music for super.engineering

A super.engineering extension that puts an Apple Music player in the right sidebar. It shows what's playing and lets you control Music.app without leaving the editor.

## Features

- **Now:** cover art and track details, a progress bar, play/pause, previous and next, favorite, volume, shuffle, repeat, and AirPlay output (several speakers at once). Playing through the Mac itself, the volume bar is the system volume, so it follows your keyboard keys. With an AirPlay speaker selected, it is Music's own volume, which is what drives AirPlay speakers.
- **Up Next:** the next five tracks of the current playlist. Click one to play it.
- **Playlists:** your own playlists with a filter. Double-click a row or press Enter to play it.
- **Stations:** save Apple Music radio stations by pasting their links, then play them with one click.
- **Search:** songs, albums, and artists in your library.
- **Palette commands** that work even when the sidebar page is closed.

## Install

Requires macOS with Music.app and super.engineering with extensions turned on (Settings > Experimental > Extensions, then restart the app).

Clone the repo anywhere, then copy the extension into your global extensions folder with the deploy script:

```sh
git clone https://github.com/simmons-OS/super-engineering-extensions.git
cd super-engineering-extensions
scripts/deploy.sh music                                        # to ~/.super.engineering/extensions/music
scripts/deploy.sh music my-other-mac:.super.engineering/extensions/music   # over SSH
scripts/deploy.sh --dry-run music                              # show what would change
```

The script copies only what the extension needs and leaves the cover cache alone. It also deletes `.ts` and `.bak` files the repo no longer has, so old modules don't linger after an update. Run it again after `git pull` to update.

Then open Music from the app's Extensions menu. It opens as a page of the right sidebar. To show it in every project, set its sidebar setting to **Sidebar > Everywhere**. If you opened it in a project before switching, that project shows two Music pages; close the extra one.

Install it in the global folder. The SDK doesn't tell an extension where its own folder is, so the cover cache assumes `~/.super.engineering/extensions/music`. Installed anywhere else, everything works except cover art.

## Permissions

The extension asks for two permissions:

- **`exec`** runs `/usr/bin/osascript` to talk to Music.app, `/usr/bin/open` to launch Music and open stations, and `/bin/sh` to create the cover cache, read a cover's size with `sips`, and delete old covers. super.engineering has no built-in way to control other apps, so this is the only route.
- **`storage`** keeps your saved stations.

It makes no network requests.

## The Automation prompt

The first time the extension talks to Music, macOS asks whether super.engineering may control Music. Click OK.

If you clicked Don't Allow, the extension shows "Can't reach Music" (osascript reports error -1743). To fix it, open System Settings > Privacy & Security > Automation, find super.engineering, turn on Music, and click Retry in the sidebar.

## Palette commands

| Command | What it does |
|---|---|
| Music: Play/Pause | Toggles playback |
| Music: Next Track | Skips ahead |
| Music: Previous Track | Goes back |
| Music: Favorite Current Track | Toggles favorite on the playing track |

## Saved stations

Music's scripting interface can't list or play radio stations, so you save them yourself:

1. In Music, open a station and choose Share > Copy Link.
2. In the extension's Playlists tab, paste the link into "Paste a station link" and press Enter.
3. Click the station to play it. Right-click it to remove it.

Only `music.apple.com/<country>/station/...` links are accepted.

## Limitations

These come from Music's AppleScript dictionary, which doesn't expose them. Apple's MusicKit would, but it needs a developer token and a different kind of app.

- **No real Up Next queue.** "Up Next" shows the next tracks of the current playlist. With shuffle on, it can't know the order, so it says so.
- **No Apple Music recommendations or stations list.** Stations work only through saved links.
- **No catalog search.** Search covers your library only.

Polling also has a cost: the extension asks Music for its state every two seconds while the sidebar page is visible (every five seconds when Music is closed), and pauses while it's hidden.

## Development

The code is TypeScript that the app loads with its types stripped, without a build step, so it avoids TypeScript features that need compiling (enums, namespaces, parameter properties, and decorators).

| File | Purpose |
|---|---|
| `main.ts` | The view: state, polling, actions, and the tab bar |
| `music.ts` | The AppleScript bridge: scripts, the osascript runner, and parsers |
| `stations.ts` | Station link validation and storage |
| `now-tab.ts`, `playlists-tab.ts`, `search-tab.ts` | One file per tab |
| `controls.ts` | Transport buttons, volume bar, AirPlay menu, and cover |
| `format.ts` | Number and time helpers |
| `tools/make_airplay.py` | Draws `airplay.png` (no dependencies) |

For type checking, `tsconfig.json` includes `../.sdk/sc.d.ts`, the SDK types the app writes next to your extensions. That path resolves when the folder sits in `~/.super.engineering/extensions/`. Run `tsc -p .` there (TypeScript 5.8 or later), or open the folder in an editor.

To check a change: `se extension check music` renders it once, and `se extension logs music` shows errors.

## License

MIT. See [LICENSE](../LICENSE).

Not affiliated with, endorsed by, or sponsored by Apple Inc. Apple Music, Music, AirPlay, and macOS are trademarks of Apple Inc.
