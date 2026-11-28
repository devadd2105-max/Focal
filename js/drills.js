// Practice challenges. Each one targets a single technique the engine can measure, so Focal can say honestly whether a photo met it.
export const DRILLS = [
  { id: 'thirds', tech: 'thirds', title: 'Rule of thirds', brief: 'Put your subject where two thirds lines cross, not in the middle.', tips: ['Turn on the 3 by 3 grid in your camera.', 'Pick the crossing that gives the subject room to look into.'] },
  { id: 'space', tech: 'negativeSpace', title: 'Negative space', brief: 'Make calm empty space a quarter or more of the picture, with a small clear subject.', tips: ['Use a plain sky, wall or water.', 'Step back and let the subject be small.'] },
  { id: 'lines', tech: 'leadingLines', title: 'Leading lines', brief: 'Use a road, rail, fence or shadow that leads the eye to the subject.', tips: ['Crouch low so the lines converge.', 'Put the subject where the lines meet.'] },
  { id: 'sym', tech: 'symmetry', title: 'Symmetry', brief: 'Centre a scene whose two halves mirror each other.', tips: ['Stand exactly on the centre line.', 'Level the camera so verticals stay straight.'] },
  { id: 'fill', tech: 'fill', title: 'Fill the frame', brief: 'Get close until the subject dominates and distractions drop out.', tips: ['Move your feet instead of zooming out.', 'Check the corners for clutter.'] },
  { id: 'sil', tech: 'silhouette', title: 'Silhouette', brief: 'Expose for a bright sky and let a clear shape go dark.', tips: ['Shoot toward the sunset.', 'Pick a subject with a clean outline.'] },
  { id: 'low', tech: 'lowKey', title: 'Low-key mood', brief: 'Mostly dark tones with small bright accents.', tips: ['Underexpose by one stop or more.', 'Light only the part you want seen.'] },
  { id: 'high', tech: 'highKey', title: 'High-key and airy', brief: 'Mostly light tones with few shadows.', tips: ['Overexpose by about one stop.', 'Use soft window light or an overcast sky.'] },
  { id: 'harm', tech: 'harmony', title: 'Colour harmony', brief: 'Build the picture around two opposite colours, or a calm set of neighbours.', tips: ['Look for orange against blue, or green against magenta.', 'Remove stray colours by changing your angle.'] },
  { id: 'layers', tech: 'layers', title: 'Layers and depth', brief: 'Include something near, something in the middle and something far.', tips: ['Put a plant, a railing or a hand in the foreground.', 'Use a small aperture so all layers stay sharp.'] },
  { id: 'frame', tech: 'frame', title: 'Frame within a frame', brief: 'Shoot through a doorway, arch or branches.', tips: ['Expose for the subject, not the frame.', 'Let the frame be darker than the scene.'] },
  { id: 'iso', tech: 'isolation', title: 'Subject isolation', brief: 'Make the subject sharp and the background soft.', tips: ['Use your widest aperture and zoom in.', 'Move the subject away from the background.'] },
  { id: 'rep', tech: 'repetition', title: 'Pattern and repetition', brief: 'Find a repeated shape, then fill the frame with it.', tips: ['Look at windows, tiles, steps and rows.', 'Break the pattern with one different element.'] },
  { id: 'diag', tech: 'diagonals', title: 'Diagonals', brief: 'Run a strong line or the subject along a corner-to-corner diagonal.', tips: ['Tilt your body, not the horizon.', 'Stairs, roads and shadows work well.'] },
];
export const dailyDrill = (date = new Date()) => DRILLS[Math.floor(date.getTime() / 86400000) % DRILLS.length];
export function gradeDrill(drill, ev) {
  const t = ev.techniques.find((x) => x.id === drill.tech);
  if (!t) return { pass: false, text: 'Focal could not check this one on this photo.' };
  return t.used ? { pass: true, text: `Found it. ${t.detail}` } : { pass: false, text: `Not found yet. ${t.how}` };
}
