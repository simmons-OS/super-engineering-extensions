// The Playlists tab: saved stations on top, then a filterable list of the
// user's own playlists (Music's built-in ones like Library are left out).

import { v_flex, h_flex, div, text, icon, icon_button, input, list } from "sc";
import type MusicView from "./main.ts";
import { formatDuration } from "./format.ts";
import { pendingRow, sectionLabel } from "./controls.ts";

export function playlistsTab(view: MusicView) {
  const pane = v_flex().flex_1().min_h(0).w_full().p(12).gap(8).child(stationsSection(view));
  if (view.playlists === null) return pane.child(pendingRow("Loading playlists…"));

  const filter = view.playlistFilter.toLowerCase();
  const shown = filter ? view.playlists.filter((playlist) => playlist.name.toLowerCase().includes(filter)) : view.playlists;

  return pane
    .child(
      h_flex().gap(6)
        .child(input("pl-filter").flex_1().value(view.playlistFilter).placeholder(`Filter ${view.playlists.length} playlists`)
          .on_change(({ value }) => { view.playlistFilter = value; view.playlistSelection = -1; }))
        .child(icon_button("refresh").id("pl-refresh").variant("ghost").tooltip("Reload playlists").on_click(() => view.reloadPlaylists()))
    )
    .child(shown.length === 0
      ? text(filter ? "No playlists match." : "No playlists found.").text_size(12).text_color("muted")
      : list("playlists").flex_1().min_h(0).selected(view.playlistSelection)
          .on_select(({ index }) => { view.playlistSelection = index; })
          .on_activate(({ index }) => { const playlist = shown[index]; if (playlist) view.playPlaylist(playlist.id); })
          .children(shown.map((playlist) =>
            h_flex().id(`pl-${playlist.id}`).h(40).px(6).gap(8).min_w(0).group("row")
              .child(icon(playlist.smart ? "sparkles" : "music").text_color("muted").flex_shrink_0())
              .child(
                v_flex().flex_1().min_w(0)
                  .child(text(playlist.name).text_size(13).truncate())
                  .child(text(playlist.duration > 0 ? formatDuration(playlist.duration) : playlist.smart ? "Smart playlist" : "Empty").text_size(11).text_color("faint").truncate())
              )
              .child(icon_button("media-play").id(`plp-${playlist.id}`).variant("ghost").tooltip("Play").invisible()
                .group_hover("row", (style) => style.visible()).on_click(() => view.playPlaylist(playlist.id)))
          )));
}

function stationsSection(view: MusicView) {
  return v_flex().gap(4).flex_shrink_0()
    .child(sectionLabel("STATIONS"))
    .children(view.stations.map((station) =>
      h_flex().id(`st-${station.url}`).h(32).px(6).gap(8).rounded(6).min_w(0).cursor_pointer()
        .hover((style) => style.bg("hover"))
        .tooltip("Open in Music · right-click to remove")
        .on_click(() => view.openStation(station))
        .context_menu([{ label: "Remove station", icon: "trash", danger: true, on_click: () => view.removeStation(station.url) }])
        .child(icon("media-sound").text_color("muted").flex_shrink_0())
        .child(text(station.name).text_size(13).truncate().flex_1().min_w(0))
    ))
    .child(
      input("station-add").value(view.stationDraft).placeholder("Paste a station link, press Enter")
        .on_change(({ value }) => { view.stationDraft = value; view.stationError = ""; })
        .on_submit(({ value }) => view.addStation(value))
    )
    .when(!!view.stationError, (el) => el.child(text(view.stationError).text_size(11).text_color("warning")))
    .child(div().h(1).w_full().bg("separator").mt(6));
}
