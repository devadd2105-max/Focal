// Which Shutterpath lesson teaches the fix for each thing Focal can find.
export const SHUTTERPATH = '../Shutter-Path/';
const L = (id, name) => ({ id, name });
const exposure = L('u2l5', 'Reading the histogram'), edges = L('u3l4', 'Edges and backgrounds'), place = L('u3l1', 'Placing the subject');
const MAP = {
  exposure, clipHi: exposure, clipLo: exposure, metering: L('u2l4', 'Metering and modes'),
  focus: L('u1l3', 'Focus and files'), eyeFocus: L('m3a', 'Autofocus areas and tracking'), groupSharp: L('u5l2', 'Depth of field'),
  motionBlur: L('u2l2', 'Shutter speed'), noise: L('u2l3', 'ISO and the triangle'),
  cast: L('u4l2', 'White balance'), saturation: L('u4l3', 'Colour'), skin: L('u4l2', 'White balance'),
  contrast: L('m9a', 'Tone, curves and colour correction'), haze: L('u4l1', 'Quality of light'), glare: L('u4l4', 'Shaping the light you have'),
  faceLight: L('u4l4', 'Shaping the light you have'), lightCharacter: L('u4l1', 'Quality of light'), catchlight: L('u6l1', 'Portraits and events'), eyesClosed: L('u6l1', 'Portraits and events'),
  horizon: L('u3l2', 'Lines, frames and space'), verticals: L('m7b', 'Architecture and interiors'), horizonPos: place, placement: place, subject: place,
  headroom: place, eyeLine: place, lookRoom: place, balance: L('u3l3', 'Balance, depth and viewpoint'),
  clutter: edges, distraction: edges, merger: edges, cut: edges, faceCut: edges, jointCut: edges, faceClip: edges, tangent: edges, blends: edges,
};
export const lessonIn = (id) => (MAP[id] ? { ...MAP[id], href: `${SHUTTERPATH}#lesson/${MAP[id].id}` } : null);
