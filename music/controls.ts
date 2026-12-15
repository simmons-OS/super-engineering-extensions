// Reusable pieces of the player UI, each working around something the app's
// controls can't do yet.

import { div, h_flex, text, icon, image, spinner } from "sc";
import type { Speaker } from "./music.ts";

// U+FE0E asks for the text (monochrome) form of each symbol rather than the
// emoji form, so it takes text_color.
export const GLYPHS = {
  previous: "⏮︎",
  play: "▶︎",
  pause: "⏸︎",
  next: "⏭︎",
  heartFilled: "♥︎",
  heartOutline: "♡︎",
};

/** Small caps heading above a section ("UP NEXT", "STATIONS"). */
export function sectionLabel(label: string) {
  return text(label).text_size(11).font_medium().text_color("muted");
}

/**
 * A round transport button. These are divs with text glyphs, not
 * icon_button: the app's buttons can't be resized and ignore text_color,
 * and the media-skip icons mean "skip 5 seconds", not previous/next track.
 */
export function transportButton(options: {
  id: string;
  glyph: string;
  tooltip: string;
  size: number;
  fontSize: number;
  disabled?: boolean;
  primary?: boolean;
  onClick: () => unknown;
}) {
  const { id, glyph, tooltip, size, fontSize, disabled = false, primary = false, onClick } = options;
  return div().id(id).w(size).h(size).rounded_full().flex_col().items_center().justify_center()
    .when(primary, (el) => el.bg("accent"))
    .when(!primary && !disabled, (el) => el.hover((style) => style.bg("hover")))
    .when(!disabled, (el) => el.cursor_pointer().on_click(onClick))
    .opacity(disabled ? 0.35 : 1)
    .tooltip(tooltip)
    .child(text(glyph).text_size(fontSize).text_color(primary ? "accent_foreground" : "text"));
}

/** A heart glyph: icons.txt has no filled heart, and buttons ignore text_color. */
export function favoriteButton(favorited: boolean, onClick: () => unknown) {
  return div().id("favorite").flex_shrink_0().px(6).py(2).rounded(6).cursor_pointer()
    .hover((style) => style.bg("hover"))
    .tooltip(favorited ? "Remove from favorites" : "Favorite")
    .on_click(onClick)
    .child(text(favorited ? GLYPHS.heartFilled : GLYPHS.heartOutline).text_size(18).text_color(favorited ? "error" : "muted"));
}

/**
 * Volume as ten clickable segments, since there's no slider and on_click
 * gives no coordinates. A segment jumps to that level; the speaker icons on
 * either side step down or up by 10.
 */
export function volumeBar(volume: number, handlers: { set: (level: number) => unknown; down: () => unknown; up: () => unknown }) {
  const lit = Math.round(volume / 10);
  const stepButton = (id: string, iconName: string, onClick: () => unknown) =>
    div().id(id).p(2).rounded(6).cursor_pointer().hover((style) => style.bg("hover")).on_click(onClick)
      .child(icon(iconName).text_color("muted"));
  return h_flex().w_full().gap(10).tooltip(`Volume ${volume}%`)
    .child(stepButton("vol-down", volume === 0 ? "media-muted" : "media-sound", handlers.down))
    .child(
      h_flex().flex_1().gap(3).children(Array.from({ length: 10 }, (_, i) =>
        div().id(`vol-${i}`).flex_1().h(14).flex_col().justify_center().cursor_pointer()
          .on_click(() => handlers.set((i + 1) * 10))
          .child(div().w_full().h(6).rounded_full().bg(i < lit ? "accent" : "border"))
      ))
    )
    .child(stepButton("vol-up", "media-sound", handlers.up));
}

/**
 * The AirPlay output picker, styled like a select field. The app's select()
 * picks one option, but AirPlay can play to several speakers at once, so
 * this is a menu of checkable rows.
 */
export function airplayMenu(speakers: Speaker[], toggle: (speaker: Speaker) => unknown) {
  if (speakers.length === 0) return null;
  const selected = speakers.filter((speaker) => speaker.selected).map((speaker) => speaker.name);
  const label = selected.length === 0 ? "Output" : selected.length === 1 ? selected[0] : `${selected.length} speakers`;
  return h_flex().id("airplay").w_full().h(32).px(10).gap(8).rounded(8).min_w(0)
    .border(1).border_color("border").bg("surface").cursor_pointer()
    .hover((style) => style.bg("hover"))
    .tooltip("AirPlay output")
    .child(image("airplay.png").w(16).h(16).flex_shrink_0())
    .child(text(label).text_size(13).truncate().flex_1().min_w(0))
    .child(icon("chevron-down").text_color("muted").flex_shrink_0())
    .menu([
      { header: "Play on" },
      ...speakers.map((speaker) => ({
        label: speaker.name,
        checked: speaker.selected,
        disabled: !speaker.available && !speaker.selected,
        on_click: () => toggle(speaker),
      })),
    ]);
}

/**
 * The album cover at full container width (minus padding), with the height
 * from the cover's own aspect ratio. flex_shrink_0 matters: children of a
 * flex column shrink by default, which would squash the cover.
 */
export function coverArt(viewWidth: number, file: string, aspect: number) {
  const side = viewWidth > 0 ? viewWidth - 24 : 240; // width is 0 before layout and in checks
  const frame = div().w(side).flex_shrink_0().rounded(8).overflow_hidden().border(1).border_color("border");
  if (file) return frame.h(Math.round(side * aspect)).child(image(file).size_full());
  return frame.h(side).bg("surface").flex_col().items_center().justify_center()
    .child(icon("music").text_color("faint").text_size(40));
}

/** A spinner beside a muted message, for loads the user is waiting on. */
export function pendingRow(message: string) {
  return h_flex().gap(8).child(spinner()).child(text(message).text_color("muted"));
}
