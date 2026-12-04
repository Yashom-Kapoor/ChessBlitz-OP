import { Image } from 'react-native';
import Svg, { Path } from 'react-native-svg';

const paths = {
    lessons: 'M11 2H43Q46 2 46 5V39Q46 42 43 42H12a2.5 2.5 0 0 0 0 5h34v5H11a9 9 0 0 1-9-9V11a9 9 0 0 1 9-9ZM14 12v5h22v-5Z',
    puzzles: 'M21 8a7 7 0 1 1 14 0h10a3 3 0 0 1 3 3v9a7 7 0 1 0 0 14v9a3 3 0 0 1-3 3H35a7 7 0 1 1-14 0H12a3 3 0 0 1-3-3v-9a7 7 0 1 1 0-14v-9a3 3 0 0 1 3-3Z',
    home: 'M1 28 25 3a3 3 0 0 1 4 0l24 25-2 3L27 8 3 31ZM8 31 27 13l19 18v17q0 4-4 4H33V36H21v16h-9q-4 0-4-4Z',
    classroom: 'M1 19 27 6l26 13v3L27 35 7 25v16H2V22Zm10 11 16 8 17-8v8Q27 55 11 38Z',
    shop: 'M3 30h21v23H8q-5 0-5-5Zm27 0h21v18q0 5-5 5H30ZM5 15h7C5 5 19-4 27 10c8-14 22-5 15 5h7a5 5 0 0 1 5 5v5H30V15h-6v10H0v-5a5 5 0 0 1 5-5Zm12 0h7c-5-12-12-8-7 0Zm13 0h7c5-8-2-12-7 0Z',
    mail: 'M6 9h42a5 5 0 0 1 5 5v1L27 32 1 15v-1a5 5 0 0 1 5-5ZM1 22l26 17 26-17v18a5 5 0 0 1-5 5H6a5 5 0 0 1-5-5Z',
    person: 'M27 3a12 12 0 1 1 0 24 12 12 0 0 1 0-24ZM7 49a20 20 0 0 1 40 0v3H7Z',
    goal: 'M11 1h5v7h22V1h5v7h5v9H6V8h5Zm-5 20h42v27q0 5-5 5H11q-5 0-5-5Zm10 13 8 9 14-16-4-3-10 12-5-5Z',
    medal: 'M12 1h12v14l-12 7Zm18 0h12v21l-12-7Zm-3 17a18 18 0 1 1 0 36 18 18 0 0 1 0-36Zm0 7-4 8-9 1 7 6-2 9 8-5 8 5-2-9 7-6-9-1Z',
    // Navigation and actions, same filled 54×54 family.
    arrowLeft: 'M49 21H24V8L3 27l21 19V33h25Z',
    arrowRight: 'M5 21h25V8l21 19-21 19V33H5Z',
    check: 'M4 28l6-6 11 11L44 10l6 6-29 29Z',
    play: 'M14 6q0-4 4-2l30 20q3 3 0 6L18 50q-4 2-4-2Z',
    lock: 'M15 22v-6a12 12 0 0 1 24 0v6h3a4 4 0 0 1 4 4v20a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4V26a4 4 0 0 1 4-4Zm6 0h12v-6a6 6 0 0 0-12 0Z',
    hint: 'M27 2a17 17 0 0 1 10 31v6H17v-6A17 17 0 0 1 27 2ZM18 43h18v3a6 6 0 0 1-6 6h-6a6 6 0 0 1-6-6Z',
    undo: 'M20 6v9h10a18 18 0 0 1 0 36H14v-8h16a10 10 0 0 0 0-20H20v9L4 19Z',
    redo: 'M34 6v9H24a18 18 0 0 0 0 36h16v-8H24a10 10 0 0 1 0-20h10v9l16-13Z',
    reset: 'M27 6a21 21 0 1 1-20 27l8-2a13 13 0 1 0 4-13l6 6H5V4l7 7A21 21 0 0 1 27 6Z',
    // Profile.
    settings: 'M23 2h8l1 7 5 2 6-4 6 6-4 6 2 5 7 1v8l-7 1-2 5 4 6-6 6-6-4-5 2-1 7h-8l-1-7-5-2-6 4-6-6 4-6-2-5-7-1v-8l7-1 2-5-4-6 6-6 6 4 5-2ZM27 19a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z',
    trophy: 'M14 4h26v4h10v6a10 10 0 0 1-10 10h-1a13 13 0 0 1-9 8v8h8v6H16v-6h8v-8a13 13 0 0 1-9-8h-1A10 10 0 0 1 4 14V8h10ZM9 13v1a5 5 0 0 0 5 5V13Zm31 0v6a5 5 0 0 0 5-5v-1Z',
    bell: 'M27 3a4 4 0 0 1 4 4v1a14 14 0 0 1 10 13v12l6 7v3H7v-3l6-7V21A14 14 0 0 1 23 8V7a4 4 0 0 1 4-4ZM21 46h12a6 6 0 0 1-12 0Z',
    signOut: 'M6 6h20v6H12v30h14v6H6Zm24 8 14 13-14 13v-9H18v-8h12Z',
    more: 'M11 21a6 6 0 1 1 0 12 6 6 0 0 1 0-12Zm16 0a6 6 0 1 1 0 12 6 6 0 0 1 0-12Zm16 0a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z',
};

const trackerAssets = {
    bolt: require('@/assets/images/trackers/blitz.png'),
    knight: require('@/assets/images/trackers/elo.png'),
} as const;

export type HomeIconName = keyof typeof paths | keyof typeof trackerAssets;
export default function HomeIcon({ name, size, color }: { name: HomeIconName; size: number; color: string }) {
    if (name === 'bolt' || name === 'knight') {
        return <Image accessible={false} source={trackerAssets[name]} resizeMode="contain"
            style={{ width: size, height: size, tintColor: color }} />;
    }
    return <Svg width={size} height={size} viewBox="0 0 54 54" accessible={false}>
        <Path d={paths[name]} fill={color} fillRule="evenodd" />
    </Svg>;
}
