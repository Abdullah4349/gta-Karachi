/**
 * Real-world Karachi missions aligned to actual OpenStreetMap intersections & roads.
 */

import { WORLD_GEO_SCALE, wgs84ToLocal } from './geoCoords';
import { MissionCheckpoint, MissionDef } from './types';

function cp(lat: number, lng: number, label: string, radius = 10): MissionCheckpoint {
  const p = wgs84ToLocal(lat, lng, WORLD_GEO_SCALE);
  return { x: p.x, z: p.z, label, radius };
}

export const MISSIONS: MissionDef[] = [
  {
    id: 'story_chai_run',
    title: 'Chai Run at Saddar',
    category: 'story',
    district: 'saddar',
    reward: 3500,
    timeLimit: 90,
    recommendedVehicle: 'mehran',
    description: 'Pick up fresh chai near Empress Market and weave across Zaibunnisa Street to Burns Road.',
    checkpoints: [
      cp(24.8615, 67.0289, 'Empress Market'),
      cp(24.8632, 67.0294, 'M.A. Jinnah North'),
      cp(24.8599, 67.0165, 'Urdu Bazaar Turn'),
      cp(24.8578, 67.0185, 'Burns Road Fresco'),
    ],
  },
  {
    id: 'story_mazar_dusk',
    title: 'Mazar-e-Quaid Procession',
    category: 'story',
    district: 'mazar',
    reward: 5000,
    timeLimit: 110,
    recommendedVehicle: 'corolla',
    description: 'Cruise from Metropole down Shahrah-e-Faisal and Shahrah-e-Qaideen to Mazar-e-Quaid.',
    checkpoints: [
      cp(24.8512, 67.0316, 'Metropole Hotel'),
      cp(24.8568, 67.0518, 'FTC Flyover'),
      cp(24.8614, 67.0630, 'Nursery Turn'),
      cp(24.8754, 67.0409, 'Mazar-e-Quaid Plaza', 14),
    ],
  },
  {
    id: 'delivery_burns_food',
    title: 'Burns Road BBQ Express',
    category: 'delivery',
    district: 'burns_road',
    reward: 4200,
    timeLimit: 115,
    recommendedVehicle: 'qingqi',
    description: 'Rush piping-hot biryani from Burns Road past Metropole & Teen Talwar straight to Sea View.',
    checkpoints: [
      cp(24.8554, 67.0196, 'Food Order Pickup'),
      cp(24.8505, 67.0270, 'Metropole Junction', 16),
      cp(24.8286, 67.0328, 'Teen Talwar', 16),
      cp(24.7942, 67.0372, 'Sea View Drop-off', 14),
    ],
  },
  {
    id: 'delivery_port_cargo',
    title: 'Karachi Port Courier',
    category: 'delivery',
    district: 'port',
    reward: 6500,
    timeLimit: 140,
    recommendedVehicle: 'bus',
    description: 'Transport urgent dockyard manifests from Native Jetty across Mai Kolachi to Clifton and FTC.',
    checkpoints: [
      cp(24.8390, 66.9945, 'Native Jetty Gate', 14),
      cp(24.8330, 67.0225, 'Mai Kolachi Bridge', 14),
      cp(24.8286, 67.0328, 'Teen Talwar', 16),
      cp(24.8322, 67.0558, 'Submarine Chowk', 16),
      cp(24.8568, 67.0518, 'FTC Expressway', 14),
    ],
  },
  {
    id: 'challenge_shahrah_sprint',
    title: 'Shahrah-e-Faisal Sprint',
    category: 'challenge',
    district: 'shahrah',
    reward: 5500,
    timeLimit: 110,
    recommendedVehicle: 'civic',
    description: 'High-speed highway sprint from Nursery past Karsaz and Stadium Road to Hassan Square.',
    checkpoints: [
      cp(24.8614, 67.0630, 'Nursery Start', 14),
      cp(24.8712, 67.0908, 'Karsaz Junction', 14),
      cp(24.8902, 67.0752, 'National Stadium', 12),
      cp(24.8962, 67.0715, 'Hassan Square', 14),
      cp(24.8794, 67.0432, 'Guru Mandir Finish', 16),
    ],
  },
  {
    id: 'challenge_seaview_drift',
    title: 'Sea View Coastal Circuit',
    category: 'challenge',
    district: 'clifton',
    reward: 6000,
    timeLimit: 130,
    recommendedVehicle: 'yamaha',
    description: 'Blast along the curved Arabian Sea Marine Drive from Boat Basin past Sea View into DHA.',
    checkpoints: [
      cp(24.8148, 66.9990, 'Boat Basin West', 12),
      cp(24.8086, 67.0165, 'Clifton Block 2'),
      cp(24.7942, 67.0372, 'Sea View Main', 12),
      cp(24.7832, 67.0545, 'DHA Phase 6 Coast', 12),
      cp(24.8058, 67.0612, 'DHA Sunset Blvd', 12),
    ],
  },
];
