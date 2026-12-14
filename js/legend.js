// What each mark on the photo means, and how it was worked out, so an estimate is never read as a measurement.
const BLUE = '#6ca6d9', AMBER = '#d6a45f', RED = '#ff6b7d', PALE = '#b4c8ff', WHITE = '#ffffff';
export function legendFor(ov, m, ev) {
  const out = [], add = (colour, name, text, method) => out.push({ colour, name, text, method });
  if (ov.grid && ov.grid !== 'off') add(WHITE, 'Composition grid', 'Guide lines for placing the subject.', 'Guide only');
  if (ov.seen) add(BLUE, 'Faces and objects', 'Boxes and eyes found in the picture. Small or partly hidden things can be missed or mislabelled.', 'Detection model');
  if (ov.subject) add(BLUE, 'Main subject', 'The area that stands out most in colour, tone and sharpness.', m.subject?.label ? 'Detection model' : 'Estimate');
  if (ov.lines) add(AMBER, 'Lines', 'Long straight edges. A red target marks where they meet.', 'Measured');
  if (ov.horizon) add(AMBER, 'Horizon', 'The flattest strong line. Amber means it is tilted, blue means level.', 'Estimate');
  if (ov.focus) add('#5fd4c4', 'Focus', 'The sharpest edges in the frame. It does not know what you meant to focus on.', 'Measured');
  if (ov.heat) add(RED, 'Sharpness map', 'Red is soft, amber is middling, blue is sharp.', 'Measured');
  if (ov.zebra) add(RED, 'Exposure map', 'Red stripes are pure white, blue stripes pure black.', 'Measured');
  if (ov.space) add(PALE, 'Empty space', 'The largest calm area.', 'Estimate');
  if (ov.dust) add(AMBER, 'Dust', 'Small dark spots in smooth areas.', 'Estimate');
  if (ov.suggest) add(WHITE, 'Crop idea', 'The crop that scores best on placement and balance. Apply it from the Crops tab, then compare before and after.', 'Estimate');
  else if (ov.crop) add(WHITE, 'Crop preview', 'What the chosen crop would keep.', 'Preview');
  return out;
}
