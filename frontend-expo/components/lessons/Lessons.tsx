import { Image } from 'react-native';
import { LessonMeta, parseLesson } from '@/utils/lessonMeta';

export const lessonPackages = {
  fork: {
    slug: 'fork',
    puzzleTheme: 'fork',
    name: 'Fork',
  },
  pin: {
    slug: 'pin',
    puzzleTheme: 'pin',
    name: 'Pin',
  },
  promotion: {
    slug: 'promotion',
    puzzleTheme: 'promotion',
    name: 'Promotion',
  },
  skewer: {
    slug: 'skewer',
    puzzleTheme: 'skewer',
    name: 'Skewer',
  },
  back_rank_mate: {
    slug: 'back_rank_mate',
    puzzleTheme: 'backRankMate',
    name: 'Back Rank Mate',
  },
  discovered_attack: {
    slug: 'discovered_attack',
    puzzleTheme: 'discoveredAttack',
    name: 'Discovered Attack',
  },
  trapped_piece: {
    slug: 'trapped_piece',
    puzzleTheme: 'trappedPiece',
    name: 'Trapped Piece',
  },
  removing_defender: {
    slug: 'removing_defender',
    puzzleTheme: 'capturingDefender',
    name: 'Removing the Defender',
  },
  smothered_mate: {
    slug: 'smothered_mate',
    puzzleTheme: 'smotheredMate',
    name: 'Smothered Mate',
  },
  zugzwang: {
    slug: 'zugzwang',
    puzzleTheme: 'zugzwang',
    name: 'Zugzwang',
  },
} as const;

export type LessonPackageSlug = keyof typeof lessonPackages;

export const lessonFiles: Record<string, any> = {
  fork: require('@/lessons/fork/fork.md'),
  pin: require('@/lessons/pin/pin.md'),
  promotion: require('@/lessons/promotion/promotion.md'),
  skewer: require('@/lessons/skewer/skewer.md'),
  back_rank_mate: require('@/lessons/back_rank_mate/back_rank_mate.md'),
  discovered_attack: require('@/lessons/discovered_attack/discovered_attack.md'),
  trapped_piece: require('@/lessons/trapped_piece/trapped_piece.md'),
  removing_defender: require('@/lessons/removing_defender/removing_defender.md'),
  smothered_mate: require('@/lessons/smothered_mate/smothered_mate.md'),
  zugzwang: require('@/lessons/zugzwang/zugzwang.md'),
  lesson1: require('@/lessons/lesson1.md'),
  lesson2: require('@/lessons/lesson2.md'),
  lesson3: require('@/lessons/lesson3.md'),
  lesson4: require('@/lessons/lesson4.md'),
  lesson5: require('@/lessons/lesson5.md'),
  lesson6: require('@/lessons/lesson6.md'),
  lesson7: require('@/lessons/lesson7.md'),
};

export function puzzleThemeForSlug(slug: string): string | undefined {
  const pack = lessonPackages[slug as LessonPackageSlug];
  return pack?.puzzleTheme;
}

export async function loadLesson(id: number): Promise<LessonMeta | null> {
    const key = Object.keys(lessonPackages)[id - 1];
    const slug = key as LessonPackageSlug | undefined;
    const asset = slug ? lessonFiles[slug] : lessonFiles[`lesson${id}`];
    if (!asset) return null;
    const uri = Image.resolveAssetSource(asset)?.uri;
    if (!uri) return null;
    const text = await (await fetch(uri)).text();
    const pack = slug ? lessonPackages[slug] : undefined;
    const lesson = parseLesson(text, id);
    return {
      ...lesson,
      title: pack?.name || lesson.title,
      description: lesson.description,
      slug: pack?.slug,
      puzzleTheme: pack?.puzzleTheme,
    };
}

export async function loadAllLessons(): Promise<LessonMeta[]> {
    const ids = Object.keys(lessonPackages).map((_, index) => index + 1);
    const lessons = await Promise.all(ids.map(loadLesson));
    return lessons.filter((l): l is LessonMeta => l !== null);
}
