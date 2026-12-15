# super.engineering extensions

Extensions for [super.engineering](https://super.engineering), by Charles Simmons.

| Extension | What it does |
|---|---|
| [Music](music/) | An Apple Music player in the right sidebar: now playing, transport, volume, AirPlay, playlists, stations, and library search. |

## Install

Requires super.engineering with extensions turned on (Settings > Experimental > Extensions, then restart the app).

Each extension lives in its own folder. Clone the repo anywhere, then copy the one you want into your global extensions folder:

```sh
git clone https://github.com/simmons-OS/super-engineering-extensions.git
cd super-engineering-extensions
scripts/deploy.sh music
```

`scripts/deploy.sh` copies only the files the app loads, into `~/.super.engineering/extensions/<id>` by default. Give it a second argument to install somewhere else, including `host:path` for another Mac over SSH, and `--dry-run` to see what would change. Run it again after `git pull` to update.

See each extension's README for its permissions, setup, and limitations.

## License

MIT. See [LICENSE](LICENSE).

Not affiliated with super.engineering or Apple.
