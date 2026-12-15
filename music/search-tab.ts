// The Search tab. It searches the user's library only: Music's AppleScript
// dictionary has no way to search the Apple Music catalog.

import { v_flex, h_flex, text, icon_button, input, list } from "sc";
import type MusicView from "./main.ts";
import { SEARCH_LIMIT } from "./music.ts";
import { pendingRow } from "./controls.ts";

export function searchTab(view: MusicView) {
  const pane = v_flex().flex_1().min_h(0).w_full().p(12).gap(8)
    .child(
      input("search").value(view.query).placeholder("Search your library, press Enter")
        .on_change(({ value }) => { view.query = value; })
        .on_submit(({ value }) => view.search(value))
    );
  if (view.searching) return pane.child(pendingRow(`Searching for "${view.searchedFor}"…`));
  if (!view.searchedFor) return pane.child(text("Songs, albums, and artists in your library. Not the Apple Music catalog.").text_size(12).text_color("faint"));
  if (view.results.length === 0) return pane.child(text(`Nothing in your library matches "${view.searchedFor}".`).text_size(12).text_color("muted"));

  const count = view.results.length >= SEARCH_LIMIT ? `First ${SEARCH_LIMIT}` : view.results.length;
  return pane
    .child(text(`${count} results · double-click or Enter to play`).text_size(11).text_color("faint"))
    .child(
      list("hits").flex_1().min_h(0).selected(view.resultSelection)
        .on_select(({ index }) => { view.resultSelection = index; })
        .on_activate(({ index }) => { const result = view.results[index]; if (result) view.playTrack(result.id); })
        .children(view.results.map((result) =>
          h_flex().id(`hit-${result.id}`).h(40).px(6).gap(8).min_w(0).group("hit")
            .child(
              v_flex().flex_1().min_w(0)
                .child(text(result.name).text_size(13).truncate())
                .child(text([result.artist, result.album].filter(Boolean).join(" · ")).text_size(11).text_color("muted").truncate())
            )
            .child(icon_button("media-play").id(`hp-${result.id}`).variant("ghost").tooltip("Play").invisible()
              .group_hover("hit", (style) => style.visible()).on_click(() => view.playTrack(result.id)))
        ))
    );
}
