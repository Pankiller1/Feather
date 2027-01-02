// Dimensions are CSS pixels inside the safe area. Scale the three pieces
// independently so the display stays square and the ring stays circular.
export function ipodLayout(width: number, height: number, coverSize?: number) {
  const sideBySide = width >= height * .97;
  const gap = Math.min(16, width * .035, height * .025);
  // Keep both buttons at the outer edges of the action row, even in split screen.
  const column = (width - 3 * gap) / 2;
  const keys = Math.min(38, height * .15, (sideBySide ? column : width * .70) / 5);
  // Use the paused cover's measured size, including on short screens.
  // The estimate is only used until the first layout measurement.
  const target = coverSize || Math.min(400, width * .78);
  const room = Math.max(0, height - keys - gap * 4);
  if (sideBySide) {
    const screen = Math.min(target, column, height - 2 * gap);
    const wheel = Math.min(306, column, room, Math.max(168, screen * .86));
    const span = Math.min(column, Math.max(wheel, keys * 5));
    const spacing = Math.min(72, Math.max(gap, width * .06), width - screen - span - 2 * gap);
    const x = (width + screen + spacing) / 2;
    const y = (height - wheel - gap - keys) / 2;
    return {
      screen: { x: (width - span - spacing) / 2, y: height / 2, size: screen },
      actions: { x, y: y + keys / 2, size: keys, span },
      wheel: { x, y: y + keys + gap + wheel / 2, size: wheel },
    };
  }
  const screen = Math.min(target, width - 2 * gap, room * .55);
  const wheel = Math.min(306, width * .60, room - screen, Math.max(168, screen * .86));
  const free = height - screen - wheel - keys;
  const x = width / 2;
  // Keep most spare space outside the controls, even in very tall windows.
  const space = Math.min(48, free * .26);
  const top = (free - 2 * space) * .4;
  return {
    screen: { x, y: top + screen / 2, size: screen },
    actions: { x, y: top + screen + space + keys / 2, size: keys, span: Math.min(Math.max(screen, keys * 5), width * .70) },
    wheel: { x, y: top + screen + 2 * space + keys + wheel / 2, size: wheel },
  };
}
