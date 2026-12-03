import { Pressable, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';

// 대화창 위의 이름표(obj_carebox.png)와 같은 모양의 버튼: 회색 판 안에 옅은 흰 테두리
export function PlateButton({ s, label, onPress, style }: { s: number; label: string; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable
      style={({ pressed }) => [styles.plate, { height: 39 * s, padding: 4 * s, borderRadius: 6 * s }, style, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
    >
      <View style={styles.frame}>
        <Text style={styles.label}>{label}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  plate: { backgroundColor: '#777777' },
  pressed: { transform: [{ scale: 0.9 }] },
  frame: { flex: 1, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.55)' },
  label: { color: '#fff', fontSize: 16 },
});
