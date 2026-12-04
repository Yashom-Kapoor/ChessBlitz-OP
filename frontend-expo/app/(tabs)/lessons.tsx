import { Pressable } from "react-native-gesture-handler";
import React, { useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import Lesson from '@/components/lessons/Lesson';
import { useFocusEffect, useGlobalSearchParams, useRouter } from 'expo-router';
import { useTheme } from '@/context/ThemeContext';
import GlobalStyle from "@/context/GlobalStyle";
import getEquidistantSinePoints from "@/utils/EquidistantSinePoints";
import LessonBubble from "@/components/lessons/LessonBubble";
import { loadAllLessons } from "@/components/lessons/Lessons";
import TabPage from "@/components/TabPage";
import { useIsTablet } from '@/hooks/useIsTablet';
import { useUser } from '@/context/UserContext';

type LessonData = {
  id: number
  name: string;
  desc: string;
  icon?: string;
  slug?: string;
  puzzleTheme?: string;
}

const LESSON_ICON = require('@/assets/images/lessons/default.png');

export default function LessonScreen() {
  const { theme } = useTheme();
  const global = useGlobalSearchParams()
  const isTablet = useIsTablet();

  const [lessons, setLessons] = useState<LessonData[]>([]);
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false);
  const router = useRouter();

  const [lessonBubble, setLessonBubble] = useState<number>(-1);
  const { userData, saveLessonProgress } = useUser();
  const completedLessons = userData.lessonsCompleted;

  useEffect(() => {
    const fetchLessons = async () => {
      try {
        const data = await loadAllLessons();
        setLessons(data.map(l => ({
          id: l.id,
          name: l.title,
          desc: l.description,
          slug: l.slug,
          puzzleTheme: l.puzzleTheme,
        })));
      } catch (error) {
        setError(true);
      } finally {
        setLoading(false);
      }
    };
    fetchLessons();
  }, []);

  useFocusEffect(
    React.useCallback(() => {
      const completed = parseInt(String(global.lessonCompleted ?? ''), 10);
      if (global.lessonCompleted) {
        if (Number.isInteger(completed)) void saveLessonProgress(completed);
        // Clear the param
        router.setParams({ lessonCompleted: undefined });
      }
    }, [global.lessonCompleted, saveLessonProgress])
  );

  const styles = GlobalStyle(theme, isTablet);
  // The lesson path is laid out across the whole width, so the page skips its standard width.
  return (
    <TabPage tab="lessons" fullBleed loading={loading}>
      {/* The lesson path is absolutely positioned, so it gets its own box below the heading. */}
      <View style={{ ...styles.scrollContainer, marginTop: 0, minHeight: undefined, height: lessons.length * 300 + 200 }}>
      <Pressable style={{flex: 1}} onPress={() => setLessonBubble(-1)}/>
      {error && (
        <Text style={{ ...styles.b, color: theme.primaryText }} >
          Couldn't load lessons
        </Text>
      )}
      {getEquidistantSinePoints(isTablet ? 220 : 130, 2.5, lessons.length * 7, lessons.length * (isTablet ? 300 : 250), isTablet ? 60 : 35).map((point, i) => {
        if (i % 7 == 0) {
          const lesson = lessons[Math.floor(i / 7)];
          if (!lesson) {
            return null;
          }
          const isAvailable = Math.floor(i / 7) < completedLessons + 1;
          const activeLesson = lessons.find((l) => l.id === lessonBubble) ?? null;
          return (
            <View key={i} style={{position: 'static'}}>
              <Lesson
                name={lesson.name}
                description={lesson.desc}
                id={lesson.id}
                icon={LESSON_ICON}
                offset={{ x: point.y, y: point.x }}
                available={isAvailable}
                onPress={() => setLessonBubble(lesson.id)}
              />
              {(lessonBubble == lesson.id) && activeLesson && (
                <LessonBubble
                  id={activeLesson.id}
                  name={activeLesson.name}
                  description={activeLesson.desc}
                  slug={activeLesson.slug}
                  offset={{ x: point.y / (isTablet ? 2 : 5), y: point.x }}
                  available={isAvailable}
                />
              )}
            </View>

          );
        }
        const isAvailable = Math.floor(i / 7) < completedLessons;
        return <View key={i} style={{ opacity: (i % 7 == 1 || i % 7 == 6 || i > lessons.length * 7 - 6) ? 0 : (isAvailable ? 1 : 0.3), height: isTablet ? 24 : 18, width: isTablet ? 24 : 18, borderRadius: '100%', backgroundColor: theme.secondaryButton, position: 'absolute', 
            left: '50%', top: 60, transform: `translate(${point.y - (isTablet ? 12 : 9)}px, ${point.x - (isTablet ? 12 : 9)}px)`, transformOrigin: 'center', pointerEvents: 'none' }} />;
      })}
      </View>
    </TabPage>
  );
}