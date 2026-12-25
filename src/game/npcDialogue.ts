import { NpcPersonality } from './types';

export type VoiceRole = 'calm' | 'vendor' | 'police' | 'dispatch' | 'tough' | 'scared' | 'angry' | 'ambient';

const CALM_LINES = [
  'Assalam-o-Alaikum! Traffic near Saddar is moving briskly today.',
  'Watch out for buses turning wide around Empress Market.',
  'Clifton Sea View breeze feels amazing around sunset!',
  'If you drive fast past speed cameras, the flash will catch you.',
  'Try switching radio stations while cruising Shahrah-e-Faisal.',
  'A fresh plate from Burns Road fixes any rough day.',
  'Heard the bridge near KPT gets packed right after five.',
  'These new potholes near Saddar will rattle your suspension!',
];

const VENDOR_LINES = [
  'Hot doodh patti chai and bun kabab right here! Take a break from traffic.',
  'Fresh mangoes and chaat! Best prices on this whole street.',
  'Park neatly outside—people rush through this corner all day.',
  'Garam samosay, fresh pakoray! Two minutes and your tea is ready, brother.',
  'Cold sugarcane juice, freshly pressed! Beat the Karachi heat!',
];

const POLICE_LINES = [
  'Keep it peaceful out here, citizen. We are watching the roads.',
  'Stay off the sidewalks when driving and obey speed limits.',
  'Report any trouble immediately—patrol units are close by.',
  'Keep your papers ready if you cross the next checkpoint.',
];

const TOUGH_LINES = [
  'Keep walking, brother. This block belongs to people who know the streets.',
  'Drive carefully around here or you will regret it.',
  'Look where you are going before bumping into me.',
  'You want trouble? Keep revving that engine on my street.',
];

const SCARED_LINES = [
  'Please, stay away! Call the police—something crazy is happening!',
  'Everybody run! Someone is causing trouble on this street!',
  'Get back! I just want to go home safely!',
  'Ya Allah, someone stop this madness!',
];

const ANGRY_LINES = [
  'Back off right now! You are asking for trouble!',
  'Hey! Keep your hands to yourself!',
  'That was a huge mistake—stay back!',
  'Are you blind?! Watch the road before you hit someone!',
];

const AMBIENT_STREET_LINES = [
  'Arre bhai, side please!',
  'Fresh chai, hot chai!',
  'Traffic on Shahrah-e-Faisal is wild today.',
  'Did you catch the cricket match last night?',
  'This heat is no joke—let us grab cold drinks near Burns Road.',
  'Sea breeze is picking up nicely from Clifton.',
  'Honk one more time, boss, the signal is still red!',
  'Save me a plate of biryani!',
];

const TRAFFIC_HORN_CALLS = [
  'Move it, brother! The light turned green!',
  'Hey! Use your indicators before cutting across!',
  'Slow down! This is not a racetrack!',
  'Arre bhai, watch the bumper!',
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

export function pickAmbientStreetLine(personality?: NpcPersonality): string {
  if (personality === 'vendor') {
    return VENDOR_LINES[Math.floor(Math.random() * VENDOR_LINES.length)];
  }
  return AMBIENT_STREET_LINES[Math.floor(Math.random() * AMBIENT_STREET_LINES.length)];
}

export function pickTrafficComplaint(): string {
  return TRAFFIC_HORN_CALLS[Math.floor(Math.random() * TRAFFIC_HORN_CALLS.length)];
}

export function voiceRoleForNpc(personality: NpcPersonality, mood: 'normal' | 'scared' | 'angry'): VoiceRole {
  if (mood === 'angry') return 'angry';
  if (mood === 'scared') return 'scared';
  if (personality === 'police') return 'police';
  if (personality === 'vendor') return 'vendor';
  if (personality === 'tough') return 'tough';
  return 'calm';
}
