// Dimensions are CSS pixels inside the safe area. Scale the three pieces
// independently so the display stays square and the ring stays circular.
export function ipodLayout(width: number, height: number) {
  const sideBySide = width >= height * .97;
  const gap = Math.min(16, width * .035, height * .025);
  // Three 34:24 buttons need space between their hit targets, even in split screen.
  const column = (width - 3 * gap) / 2;
  const keys = Math.min(42, height * .15, (sideBySide ? column : width * .76) / 5);
  const room = Math.max(0, height - keys - gap * 4);
  if (sideBySide) {
    const screen = Math.min(420, column, height - 2 * gap);
    const wheel = Math.min(340, column, room);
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
  const screen = Math.min(420, width * .82, room * .55);
  const wheel = Math.min(340, width * .66, room - screen);
  const free = height - screen - wheel - keys;
  const x = width / 2;
  // Keep most spare space outside the controls, even in very tall windows.
  const space = Math.min(48, free * .26);
  const top = (free - 2 * space) * .4;
  return {
    screen: { x, y: top + screen / 2, size: screen },
    actions: { x, y: top + screen + space + keys / 2, size: keys, span: Math.min(Math.max(screen, keys * 5), width * .76) },
    wheel: { x, y: top + screen + 2 * space + keys + wheel / 2, size: wheel },
  };
}
