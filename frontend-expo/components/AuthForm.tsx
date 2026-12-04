import { ReactNode } from 'react';
import { Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import ChunkyButton from '@/components/ui/ChunkyButton';
import { Themes } from '@/constants/Themes';
import GlobalStyle from '@/context/GlobalStyle';
import { AUTH } from '@/constants/Colors';
import ChessBlitzLogo from '@/assets/images/brand/chessblitz_logo.svg';

/** The logo file's own width and height, so it scales without stretching. */
const LOGO_ASPECT = 83 / 433;

// Shared pieces for the landing, log in and sign up screens, styled after the auth mockup.
const theme = Themes.default;

export function AuthCard({ isTablet, children }: { isTablet: boolean; children: ReactNode }) {
    return (
        <View style={{
            width: isTablet ? '56%' : '86%',
            padding: isTablet ? 36 : 26,
            gap: isTablet ? 20 : 16,
            borderRadius: isTablet ? 30 : 20,
            backgroundColor: AUTH.card,
            borderWidth: 1,
            borderColor: AUTH.cardBorder,
        }}>
            {children}
        </View>
    );
}

/** The ChessBlitz logo at the top of the auth card. */
export function AuthTitle({ isTablet }: { isTablet: boolean }) {
    const width = isTablet ? 380 : 260;
    return (
        <View style={{ alignItems: 'center', marginBottom: 10 }}>
            <View accessible accessibilityRole="header" accessibilityLabel="ChessBlitz">
                <ChessBlitzLogo width={width} height={Math.round(width * LOGO_ASPECT)} />
            </View>
        </View>
    );
}

export function AuthField({ isTablet, label, required, style, ...inputProps }: TextInputProps & { isTablet: boolean; label: string; required?: boolean }) {
    const styles = GlobalStyle(theme, isTablet);
    return (
        <View style={[{ gap: 6 }, style as ViewStyle]}>
            <Text style={[styles.h5, { color: theme.primaryText, fontWeight: 'bold' }]}>
                {required && <Text style={{ color: AUTH.required }}>*</Text>}{label}
            </Text>
            <TextInput
                placeholderTextColor={AUTH.placeholder}
                autoCapitalize="none"
                autoCorrect={false}
                {...inputProps}
                style={[styles.h5, {
                    backgroundColor: AUTH.field,
                    color: theme.secondaryText,
                    borderRadius: isTablet ? 20 : 16,
                    paddingVertical: isTablet ? 14 : 10,
                    paddingHorizontal: 20,
                    lineHeight: undefined,
                }]}
            />
        </View>
    );
}

/** The auth screens' button: the yellow primary by default, or any colour for a secondary action. */
export function AuthButton({ title, onPress, disabled, color = AUTH.button, textColor = theme.secondaryText, style }: {
    isTablet: boolean; title: string; onPress?: () => void; disabled?: boolean;
    color?: string; textColor?: string; style?: ViewStyle;
}) {
    return (
        <ChunkyButton title={title} onPress={onPress} disabled={disabled}
            color={color} textColor={textColor}
            style={[{ alignSelf: 'stretch', marginTop: 10 }, style]} />
    );
}
