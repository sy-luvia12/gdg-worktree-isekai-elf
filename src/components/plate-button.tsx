import { Pressable, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';

// 대화창 그림(obj_textbox.png)과 같은 색의 버튼: 밝은 회색 테두리 안에 조금 어두운 판과 안쪽 선
export function PlateButton({ s, label, onPress, style }: { s: number; label: string; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable
      style={({ pressed }) => [styles.plate, { height: 39 * s, padding: 3 * s, borderRadius: 2 * s }, style, pressed && styles.pressed]}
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
  plate: { backgroundColor: '#929292' },
  pressed: { transform: [{ scale: 0.9 }] },
  frame: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#747474', borderWidth: 1, borderColor: '#6a6a6a' },
  label: { color: '#fff', fontSize: 16 },
});
