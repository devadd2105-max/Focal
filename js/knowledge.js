// The coaching knowledge: how to shoot each kind of picture, a plain-words verdict, and the judges' view.
// Written for Focal from standard photographic practice. The twelve headings in judgeView() are the Professional
// Photographers of America's "12 elements of a merit image"; the questions and ratings here are Focal's own.

export const PLAYBOOK = {
  portrait: { title: 'Shooting a portrait', settings: [['Aperture', 'f/1.8 to f/4'], ['Shutter', '1/200 s or faster'], ['Focal length', '50 to 135 mm equivalent'], ['Focus', 'Eye detection, nearer eye']],
    light: 'Open shade or a window to one side. Turn the person until you see a small reflection in both eyes.', frame: 'Eyes near the upper third. Space on the side they face. Crop between joints, never through them.',
    mistakes: ['Harsh midday sun from above', 'Standing right against the background', 'A wide lens held close, which enlarges the nose'], tries: ['Take one step so a calmer background sits behind the head.', 'Drop or raise the camera to their eye level.', 'Give them something to do, then shoot between poses.'] },
  group: { title: 'Shooting a group', settings: [['Aperture', 'f/4 to f/8'], ['Shutter', '1/200 s or faster'], ['Focus', 'A third of the way into the group'], ['Drive', 'Burst, at least 5 frames']],
    light: 'Even light with everyone turned the same way. Avoid dappled shade, which puts bright patches on faces.', frame: 'Faces at different heights, shoulders overlapping, a little room at the sides for cropping.',
    mistakes: ['One frame only, so someone blinks', 'Back row softer than the front', 'A crop that trims the people at the ends'], tries: ['Bring the group closer together than feels natural.', 'Ask them to close their eyes and open on three.', 'Shoot from slightly above so every face is clear.'] },
  people: { title: 'Shooting people in a scene', settings: [['Aperture', 'f/5.6 to f/8'], ['Shutter', '1/500 s for walkers'], ['ISO', 'Auto, with a cap'], ['Focus', 'Zone or pre-focus']],
    light: 'Look for a patch of light or a clean shadow edge, then wait for someone to walk into it.', frame: 'Layer it: something near, the person, something behind. Give a walking figure room ahead.',
    mistakes: ['Shooting from too far away', 'Overlapping figures that merge', 'Raising the camera only after the moment'], tries: ['Pick the background first and wait.', 'Move one step closer than is comfortable.', 'Watch for a gesture or a glance before pressing.'] },
  pet: { title: 'Shooting animals', settings: [['Aperture', 'f/2.8 to f/5.6'], ['Shutter', '1/500 s, 1/1000 s if running'], ['Focus', 'Animal eye detection or continuous AF'], ['Drive', 'Burst']],
    light: 'Soft daylight. Flash frightens many animals and turns eyes green.', frame: 'Get down to their eye level. Leave room in the direction of the nose.',
    mistakes: ['Shooting down from standing height', 'A slow shutter on a moving animal', 'Cutting off ears or paws by accident'], tries: ['Lie on the ground for the next frame.', 'Make a small noise to get their ears up.', 'Wait for a behaviour, such as a yawn or a stretch.'] },
  vehicle: { title: 'Shooting vehicles', settings: [['Aperture', 'f/4 to f/8'], ['Shutter', '1/60 s to pan, 1/1000 s to freeze'], ['ISO', '100 to 400'], ['Filter', 'Polariser for glare']],
    light: 'Low sun or an overcast sky. Watch what the paintwork reflects.', frame: 'A front three-quarter angle, camera around headlight height, space ahead of the nose.',
    mistakes: ['A pole or bin growing out of the roof', 'Freezing the wheels so a moving car looks parked', 'Cropping the tyres'], tries: ['Pan with a moving vehicle at 1/60 s.', 'Crouch and fill the frame.', 'Walk round it once before choosing the angle.'] },
  food: { title: 'Shooting food', settings: [['Aperture', 'f/2.8 to f/5.6'], ['Shutter', '1/125 s'], ['White balance', 'Set it from the plate'], ['Angle', '45° or straight down']],
    light: 'Window light from the side or behind. Turn off coloured room lights.', frame: 'One hero dish, odd numbers of small items, nothing bright at the edges.',
    mistakes: ['Flash from the camera, which flattens texture', 'Mixed daylight and indoor bulbs', 'A cluttered table'], tries: ['Move the plate beside a window.', 'Shoot it from straight above and from 45°, then compare.', 'Remove one prop.'] },
  object: { title: 'Shooting an object', settings: [['Aperture', 'f/5.6 to f/11'], ['Shutter', 'Tripod, any speed'], ['ISO', '100'], ['White balance', 'Custom, from grey or white']],
    light: 'One large soft light from the side and a white card opposite.', frame: 'A plain backdrop, the object filling at least a third of the frame, edges checked.',
    mistakes: ['A busy surface behind it', 'Ceiling lights that give a colour cast', 'Reflections of the room'], tries: ['Put a sheet of paper behind and under it.', 'Turn it a few degrees at a time and watch the highlights.', 'Get closer.'] },
  night: { title: 'Shooting at night', settings: [['Aperture', 'f/2 to f/8'], ['Shutter', 'Seconds on a tripod'], ['ISO', '100 to 800 on a tripod'], ['Timer', '2 s, so your touch does not shake it']],
    light: 'Blue hour, just after sunset, keeps colour in the sky and matches the street lights.', frame: 'Find one bright anchor and let the dark areas stay dark.',
    mistakes: ['Hand-holding a slow shutter', 'Letting auto exposure turn night into grey', 'Blown signs and lamps'], tries: ['Rest the camera on a wall and use the timer.', 'Dial in -1 exposure compensation.', 'Come back twenty minutes earlier for colour in the sky.'] },
  landscape: { title: 'Shooting a landscape', settings: [['Aperture', 'f/8 to f/11'], ['Shutter', 'Tripod below 1/60 s'], ['ISO', '100'], ['Focus', 'About a third into the scene']],
    light: 'The hour after sunrise or before sunset, when low light shows the shape of the land.', frame: 'Horizon on a third, something close for depth, a line that leads inward.',
    mistakes: ['A horizon through the middle by habit', 'An empty foreground', 'Flat midday light'], tries: ['Find a rock, flower or rail for the foreground.', 'Try the same view vertically.', 'Wait for cloud to break the light.'] },
  architecture: { title: 'Shooting architecture', settings: [['Aperture', 'f/8'], ['Shutter', '1/125 s or a tripod'], ['ISO', '100 to 400'], ['Level', 'Use the camera grid or level']],
    light: 'Side light for texture, or blue hour for lit windows.', frame: 'Either exactly centred and level, or clearly at an angle. Nothing in between.',
    mistakes: ['Tilting up so the walls fall backwards', 'Almost but not quite symmetrical', 'Cutting the top of a tower'], tries: ['Stand further back and zoom in to keep verticals upright.', 'Centre yourself exactly on the axis.', 'Include a person for scale.'] },
  general: { title: 'For your next shot', settings: [['Mode', 'Aperture priority'], ['Aperture', 'f/4 to f/8'], ['Shutter', '1 / focal length or faster'], ['ISO', 'As low as the shutter allows']],
    light: 'Notice where the light comes from before you choose where to stand.', frame: 'Decide what the picture is about, then remove what does not help.',
    mistakes: ['More than one subject competing', 'Not checking the edges', 'Shooting everything from head height'], tries: ['Take one step closer.', 'Try a low and a high viewpoint.', 'Ask what you would crop out, then leave it out in camera.'] },
};
export const playbookFor = (kind) => PLAYBOOK[kind] || PLAYBOOK.general;

const WHAT = { portrait: 'portrait', group: 'group photo', people: 'picture of people in a scene', pet: 'animal photo', vehicle: 'vehicle photo', food: 'food photo', object: 'picture of an object', night: 'night scene', landscape: 'landscape', architecture: 'architecture shot', general: 'picture' };

/** Two or three plain sentences: what it is, what works, what to do first. */
export function verdictText(r, m) {
  const what = WHAT[m.scene?.kind] || 'picture', parts = [];
  const lead = r.overall >= 82 ? `This is a strong ${what}.` : r.overall >= 70 ? `This is a good ${what} with room to improve.` : r.overall >= 50 ? `This ${what} has a base to work from, but something is holding it back.` : `This ${what} needs another try.`;
  parts.push(lead);
  const good = r.findings.find((f) => f.state === 'good' && ['eyeFocus', 'eyeLine', 'eyesClosed'].includes(f.id)) || null;
  if (good) parts.push(`Working well: ${good.title.toLowerCase()}.`);
  else if (r.strengths[0]) parts.push(`Working well: ${r.strengths[0].title.toLowerCase()}.`);
  const fix = r.fixFirst[0];
  if (fix) parts.push(`First thing to change: ${fix.title.toLowerCase()}.`);
  else if (r.lifts[0]) parts.push(`To lift it: ${r.lifts[0].title.toLowerCase()}.`);
  return parts.join(' ');
}

const mark = (v) => (v >= 80 ? 'strong' : v >= 60 ? 'fair' : 'weak');

/** The twelve elements judges use. Some can be estimated from the measurements; the rest only you can answer. */
export function judgeView(r, m) {
  const s = r.scores, n = r.techniques.filter((t) => t.used).length, I = m.impact;
  const est = (name, value, note) => ({ name, rating: mark(value), value: Math.round(value), note });
  const ask = (name, question) => ({ name, rating: 'yours', question });
  return [
    est('Impact', s.impact, 'How strongly one thing stands out, with its light, colour and depth.'),
    est('Technical excellence', (s.focus + s.light) / 2, 'Sharpness, exposure, noise and clipping.'),
    ask('Creativity', 'What did you do that the next person with a camera would not have?'),
    ask('Style', 'Does the light, angle and finish suit this subject, and is it recognisably a choice?'),
    est('Composition', s.comp, `${n} classic technique${n === 1 ? '' : 's'} found, weighed against framing faults.`),
    ask('Presentation', 'Are the crop shape, border and finish right for where it will be shown?'),
    est('Colour balance', s.colour, 'Casts, over-saturation and how well the colours sit together.'),
    est('Centre of interest', Math.min(100, 40 + 60 * (I?.separation ?? 0.4) + (m.scene?.detected && m.subject?.label ? 15 : 0)), 'Whether the eye knows where to go first.'),
    est('Lighting', s.light, 'Exposure and tonal range. Whether the light flatters is your call.'),
    ask('Subject matter', 'Does the subject suit the story you are telling?'),
    ask('Technique', 'Did the way you captured it (shutter, aperture, timing, viewpoint) serve the idea?'),
    ask('Story telling', 'What would a stranger say is happening here? Is it what you meant?'),
  ];
}
