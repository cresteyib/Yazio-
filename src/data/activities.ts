import type { ActivityDefinition } from '../types';

export const ACTIVITIES_DB: ActivityDefinition[] = [
  {
    id: 'running',
    name: 'Course à pied',
    emoji: '🏃',
    met: 9.8,
    defaultMinutes: 30,
    category: 'Cardio',
  },
  {
    id: 'walking',
    name: 'Marche rapide',
    emoji: '🚶',
    met: 4.3,
    defaultMinutes: 45,
    category: 'Quotidien',
  },
  {
    id: 'strength',
    name: 'Musculation',
    emoji: '🏋️',
    met: 6.0,
    defaultMinutes: 45,
    category: 'Force',
  },
  {
    id: 'cycling',
    name: 'Vélo / Cyclisme',
    emoji: '🚴',
    met: 7.5,
    defaultMinutes: 40,
    category: 'Cardio',
  },
  {
    id: 'swimming',
    name: 'Natation',
    emoji: '🏊',
    met: 8.0,
    defaultMinutes: 30,
    category: 'Endurance',
  },
  {
    id: 'hiit',
    name: 'HIIT / Cross-training',
    emoji: '🔥',
    met: 8.5,
    defaultMinutes: 25,
    category: 'Intense',
  },
  {
    id: 'yoga',
    name: 'Yoga & Mobilité',
    emoji: '🧘',
    met: 3.0,
    defaultMinutes: 35,
    category: 'Bien-être',
  },
];

export function estimateActivityCalories(met: number, weightKg: number, minutes: number): number {
  const safeWeight = Math.max(40, weightKg);
  const safeMin = Math.max(1, minutes);
  return Math.round(met * safeWeight * (safeMin / 60));
}
