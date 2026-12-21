import { NpcPersonality } from './types';

const CALM_LINES = [
  'Assalam-o-Alaikum! Traffic near Saddar is moving briskly today.',
  'Watch out for buses turning wide around Empress Market.',
  'Clifton Sea View feels amazing around sunset!',
  'If you drive fast past speed cameras, the flash will catch you.',
  'Try switching radio stations while cruising Shahrah-e-Faisal.',
  'A fresh plate from Burns Road fixes any rough day.',
];

const VENDOR_LINES = [
  'Hot doodh patti chai and bun kabab right here! Take a break from traffic.',
  'Fresh mangoes and chaat! Best prices on this whole street.',
  'Park neatly outside—people rush through this corner all day.',
];

const POLICE_LINES = [
  'Keep it peaceful out here, citizen. We are watching the roads.',
  'Stay off the sidewalks when driving and obey speed limits.',
  'Report any trouble immediately—patrol units are close by.',
];

const TOUGH_LINES = [
  'Keep walking, brother. This block belongs to people who know the streets.',
  'Drive carefully around here or you will regret it.',
  'Look where you are going before bumping into me.',
];

const SCARED_LINES = [
  'Please, stay away! Call the police—something crazy is happening!',
  'Everybody run! Someone is causing trouble on this street!',
  'Get back! I just want to go home safely!',
];

const ANGRY_LINES = [
  'Back off right now! You are asking for trouble!',
  'Hey! Keep your hands to yourself!',
  'That was a huge mistake—stay back!',
];

export function pickPedestrianLine(
  personality: NpcPersonality,
  mood: 'normal' | 'scared' | 'angry'
): string {
  if (mood === 'angry') return ANGRY_LINES[Math.floor(Math.random() * ANGRY_LINES.length)];
  if (mood === 'scared') return SCARED_LINES[Math.floor(Math.random() * SCARED_LINES.length)];
  if (personality === 'police') return POLICE_LINES[Math.floor(Math.random() * POLICE_LINES.length)];
  if (personality === 'vendor') return VENDOR_LINES[Math.floor(Math.random() * VENDOR_LINES.length)];
  if (personality === 'tough') return TOUGH_LINES[Math.floor(Math.random() * TOUGH_LINES.length)];
  return CALM_LINES[Math.floor(Math.random() * CALM_LINES.length)];
}
