// The Now tab: cover, track info, progress, transport, volume, shuffle and
// repeat, AirPlay, and Up Next. Also draws the loading, error, and
// "Music isn't open" states, which show without the tab bar.

import { v_flex, h_flex, div, text, icon, button, badge } from "sc";
import type MusicView from "./main.ts";
import { clamp, formatClock } from "./format.ts";
import { GLYPHS, airplayMenu, coverArt, favoriteButton, sectionLabel, transportButton, volumeBar } from "./controls.ts";

const REPEAT_LABELS: Record<string, string> = { off: "Repeat off", one: "Repeat one", all: "Repeat all" };

export function nowTab(view: MusicView) {
  // Under the tab bar the body fills what's left; on its own it fills the view.
  const root = view.connected()
    ? v_flex().id("root").flex_1().min_h(0).w_full().overflow_y_scroll().p(12).gap(12)
    : v_flex().id("root").size_full().overflow_y_scroll().p(12).gap(12);

  if (view.status === "loading") {
    return root.child(h_flex().gap(8).child(icon("music").text_color("muted")).child(text("Connecting to Music…").text_color("muted")));
  }
  if (view.status === "error") {
    return root
      .child(h_flex().gap(8).child(icon("alert-triangle").text_color("warning")).child(text("Can't reach Music").font_medium()))
      .child(text(view.errorMessage).text_size(12).text_color("muted").line_clamp(6))
      .child(button("Retry").id("retry").icon("refresh").on_click(() => view.poll()));
  }
  if (view.status === "closed") {
    return root
      .child(cover(view))
      .child(text("Music isn't open").font_medium().text_color("muted"))
      .child(button("Open Music").id("open").icon("music").variant("primary").on_click(() => view.openMusic()));
  }

  const track = view.track;
  const duration = track ? track.duration : 0;
  const progress = duration > 0 ? clamp((view.position / duration) * 100, 0, 100) : 0;

  return root
    .child(cover(view))
    .child(
      h_flex().items_start().gap(8)
        .child(
          v_flex().gap(2).min_w(0).flex_1()
            .child(text(track ? track.name : "Nothing playing").font_semibold().text_size(15).line_clamp(2))
            .child(text(track ? [track.artist, track.album].filter(Boolean).join(" · ") : "Pick something in Music").text_size(12).text_color("muted").truncate())
        )
        .when(!!track, (el) => el.child(favoriteButton(!!track && track.favorited, () => view.act("favorite"))))
    )
    .child(
      v_flex().gap(4)
        .child(div().w_full().h(4).rounded_full().bg("border").overflow_hidden().child(div().h_full().w(`${progress}%`).bg("accent").rounded_full()))
        .child(
          h_flex().justify_between()
            .child(text(formatClock(view.position)).text_size(11).text_color("muted").tabular())
            .child(text(formatClock(duration)).text_size(11).text_color("muted").tabular())
        )
    )
    .child(
      h_flex().justify_center().gap(20)
        .child(transportButton({ id: "prev", glyph: GLYPHS.previous, tooltip: "Previous", size: 44, fontSize: 22, disabled: !track, onClick: () => view.act("previous") }))
        .child(transportButton({
          id: "play",
          glyph: view.playing ? GLYPHS.pause : GLYPHS.play,
          tooltip: view.playing ? "Pause" : "Play",
          size: 56,
          fontSize: 26,
          primary: true,
          onClick: () => view.act("play-pause"),
        }))
        .child(transportButton({ id: "next", glyph: GLYPHS.next, tooltip: "Next", size: 44, fontSize: 22, disabled: !track, onClick: () => view.act("next") }))
    )
    .child(volumeBar(view.volume, {
      set: (level) => view.changeVolume(level),
      down: () => view.changeVolume(view.volume - 10),
      up: () => view.changeVolume(view.volume + 10),
    }))
    .child(
      h_flex().justify_center().gap(6)
        .child(
          badge(view.shuffle ? "Shuffle on" : "Shuffle off").id("shuffle").color(view.shuffle ? "accent" : "muted")
            .cursor_pointer().tooltip("Toggle shuffle").on_click(() => view.act("shuffle"))
        )
        .child(
          badge(REPEAT_LABELS[view.repeat] ?? REPEAT_LABELS.all).id("repeat")
            .color(view.repeat === "off" ? "muted" : "accent").cursor_pointer()
            .menu([
              { label: "Off", checked: view.repeat === "off", on_click: () => view.act("repeat-off") },
              { label: "All", checked: view.repeat === "all", on_click: () => view.act("repeat-all") },
              { label: "One", checked: view.repeat === "one", on_click: () => view.act("repeat-one") },
            ])
        )
    )
    .child(airplayMenu(view.speakers, (speaker) => view.toggleSpeaker(speaker)))
    .child(upNext(view));
}

function cover(view: MusicView) {
  return coverArt(view.context.width, view.artFile, view.artAspect);
}

function upNext(view: MusicView) {
  if (!view.track) return null;
  if (view.shuffle) {
    // With shuffle on, playlist order isn't play order, so don't pretend.
    return v_flex().gap(4).pt(4).border_t(1).border_color("separator")
      .child(sectionLabel("UP NEXT"))
      .child(text("Shuffle is on, so Music doesn't expose the order.").text_size(12).text_color("faint"));
  }
  if (view.upNext.length === 0) return null;
  return v_flex().gap(2).pt(8).border_t(1).border_color("separator")
    .child(h_flex().gap(4).min_w(0).pb(2).child(sectionLabel("UP NEXT")).child(text(`· ${view.upNextPlaylist}`).text_size(11).text_color("faint").truncate()))
    .children(view.upNext.map((queued) =>
      v_flex().id(`up-${queued.index}`).h(38).justify_center().px(6).rounded(6).min_w(0).cursor_pointer()
        .hover((style) => style.bg("hover"))
        .tooltip("Play now")
        .on_click(() => view.playFromPlaylist(queued.index))
        .child(text(queued.name).text_size(13).truncate())
        .child(text(queued.artist).text_size(11).text_color("muted").truncate())
    ));
}
