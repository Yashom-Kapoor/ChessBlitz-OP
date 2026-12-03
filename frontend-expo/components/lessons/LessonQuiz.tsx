import GlassBlurView from '@/components/GlassBlurView';
import { BackgroundContext } from '@/context/Backgrounds';
import GlobalStyle from '@/context/GlobalStyle';
import { useTheme } from '@/context/ThemeContext';
import { parseQuiz, type QuizChoice } from '@/utils/ParseQuiz';
import { useGlobalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';

interface LessonQuizProps {
  quizText: string;
  page: number;
  isLastPage: boolean;
  pageBack: () => void;
  pageForward: () => void;
}

function shuffleChoices(choices: QuizChoice[]): QuizChoice[] {
  const next = [...choices];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

export default function LessonQuiz({
  quizText,
  page,
  isLastPage,
  pageBack,
  pageForward,
}: LessonQuizProps) {
  const { theme } = useTheme();
  const isTablet = useGlobalSearchParams().isTablet === 'true';
  const styles = GlobalStyle(theme, isTablet);
  const radius = isTablet ? 30 : 20;
  const wrongAccent = theme.dark ? '#FF9292' : '#A82D39';
  const correctAccent = theme.dark ? '#8FE3B0' : '#1C6740';

  const parsed = useMemo(() => parseQuiz(quizText), [quizText]);
  const [choices] = useState(() => shuffleChoices(parsed.choices));
  const [selectedWrong, setSelectedWrong] = useState<Set<number>>(() => new Set());
  const [solved, setSolved] = useState(false);
  const [correctIndex, setCorrectIndex] = useState<number | null>(null);

  function onPick(index: number) {
    if (solved || selectedWrong.has(index)) return;
    const choice = choices[index];
    if (!choice) return;

    if (choice.correct) {
      setCorrectIndex(index);
      setSolved(true);
      return;
    }

    setSelectedWrong((prev) => {
      const next = new Set(prev);
      next.add(index);
      return next;
    });
  }

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: theme.background }}>
      <BackgroundContext theme={theme}>
        <ScrollView contentContainerStyle={{ ...styles.scrollContainer }}>
          <Animated.View entering={ZoomIn.duration(280)} style={localStyles.card}>
            <GlassBlurView
              theme={theme}
              isTablet={isTablet}
              color={theme.primaryButton}
              glass="clear"
              borderRadius={radius}
            />
            <Text style={{ ...styles.h2, color: theme.titleText, marginBottom: 8 }}>
              Quick check
            </Text>
            <Text style={{ ...styles.h3, color: theme.primaryText }}>
              {parsed.question}
            </Text>

            <View style={{ gap: isTablet ? 16 : 12, marginTop: isTablet ? 24 : 18 }}>
              {choices.map((choice, index) => {
                const isWrong = selectedWrong.has(index);
                const isCorrectPick = solved && correctIndex === index;
                const locked = solved || isWrong;
                const fill = isWrong
                  ? wrongAccent
                  : isCorrectPick
                    ? correctAccent
                    : theme.secondaryButton;
                const labelColor = isWrong || isCorrectPick
                  ? '#FFFFFF'
                  : theme.secondaryText;

                return (
                  <TouchableOpacity
                    key={`${index}-${choice.text}`}
                    disabled={locked}
                    onPress={() => onPick(index)}
                    style={{
                      opacity: isWrong ? 0.55 : 1,
                      borderRadius: radius,
                      overflow: 'hidden',
                    }}
                  >
                    <View style={{ borderRadius: radius, padding: isTablet ? 18 : 14 }}>
                      <GlassBlurView
                        theme={theme}
                        isTablet={isTablet}
                        color={fill}
                        glass="clear"
                        borderRadius={radius}
                        solid={isWrong || isCorrectPick}
                      />
                      <Text style={{ ...styles.h4, color: labelColor }}>
                        {choice.text}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>

            {solved && parsed.explanation ? (
              <Animated.View entering={FadeIn.duration(220)} style={{ marginTop: isTablet ? 22 : 16 }}>
                <Text style={{ ...styles.p, color: theme.primaryText }}>
                  {parsed.explanation}
                </Text>
              </Animated.View>
            ) : null}
          </Animated.View>

          <View style={{ ...styles.hStack, gap: isTablet ? 30 : 20 }}>
            <TouchableOpacity
              style={{ flex: 1, opacity: page > 1 ? 1 : 0.4 }}
              onPress={() => {
                if (page > 1) pageBack();
              }}
            >
              <GlassBlurView theme={theme} isTablet={isTablet} color={theme.primaryButton} glass="clear" />
              <Text style={{ ...styles.h4, color: theme.primaryText, textAlign: 'center', padding: 15 }}>
                Previous
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={{ flex: 1, opacity: solved ? 1 : 0.4 }}
              disabled={!solved}
              onPress={() => {
                if (solved) pageForward();
              }}
            >
              <GlassBlurView theme={theme} isTablet={isTablet} color={theme.secondaryButton} glass="clear" />
              <Text style={{ ...styles.h4, color: theme.secondaryText, textAlign: 'center', padding: 15 }}>
                {isLastPage ? 'Complete' : 'Continue'}
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </BackgroundContext>
    </GestureHandlerRootView>
  );
}

const localStyles = StyleSheet.create({
  card: {
    width: '100%',
    padding: 20,
    overflow: 'hidden',
  },
});
