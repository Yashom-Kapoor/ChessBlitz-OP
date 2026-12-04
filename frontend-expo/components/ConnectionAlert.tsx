import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Modal, Text, TouchableOpacity, View } from 'react-native';
import { AuthButton } from '@/components/AuthForm';
import { AUTH } from '@/constants/Colors';
import { Themes } from '@/constants/Themes';
import GlobalStyle from '@/context/GlobalStyle';
import { useIsTablet } from '@/hooks/useIsTablet';
import type { ConnectionStatus } from '@/utils/network';

type Problem = Exclude<ConnectionStatus, 'ok'>;

export const CONNECTION_COPY: Record<Problem, { icon: 'wifi-off' | 'cloud-off-outline'; title: string; body: string }> = {
  offline: {
    icon: 'wifi-off',
    title: "You're offline",
    body: 'Check your Wi-Fi or mobile data, then try again.',
  },
  server: {
    icon: 'cloud-off-outline',
    title: "Can't reach ChessBlitz",
    body: "Our servers aren't answering. They may be starting up, so try again in a moment.",
  },
};

const theme = Themes.default;

/** Shown instead of letting the player into an app that can't load anything. */
export default function ConnectionAlert({ visible, kind, retrying = false, onRetry, onCancel }: {
  visible: boolean;
  kind: Problem;
  retrying?: boolean;
  onRetry: () => void;
  onCancel?: () => void;
}) {
  const isTablet = useIsTablet();
  const styles = GlobalStyle(theme, isTablet);
  const copy = CONNECTION_COPY[kind];

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onCancel}>
      <View style={{ flex: 1, backgroundColor: AUTH.backdrop, alignItems: 'center', justifyContent: 'center' }}>
        <View
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
          style={{
            width: isTablet ? '50%' : '85%',
            padding: isTablet ? 30 : 22,
            gap: isTablet ? 14 : 10,
            borderRadius: isTablet ? 30 : 20,
            backgroundColor: AUTH.alertCard,
            borderWidth: 1,
            borderColor: AUTH.cardBorder,
            alignItems: 'center',
          }}>
          <MaterialCommunityIcons testID={`connection-icon-${copy.icon}`} name={copy.icon}
            size={isTablet ? 64 : 52} color={AUTH.title} accessibilityElementsHidden importantForAccessibility="no" />
          <Text style={[styles.h3, { color: theme.primaryText, textAlign: 'center' }]}>{copy.title}</Text>
          <Text style={[styles.h5, { color: theme.primaryText, textAlign: 'center' }]}>{copy.body}</Text>
          <AuthButton isTablet={isTablet} title={retrying ? 'Checking...' : 'Try again'} onPress={onRetry} disabled={retrying} />
          {onCancel && (
            <TouchableOpacity accessibilityRole="button" onPress={onCancel} disabled={retrying} style={{ padding: 8 }}>
              <Text style={[styles.h5, { color: theme.primaryText, textDecorationLine: 'underline' }]}>Cancel</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </Modal>
  );
}
