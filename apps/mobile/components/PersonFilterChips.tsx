import { ScrollView, Text, TouchableOpacity, View } from "react-native";
import type { GiftPersonChip, GiftPersonFilter } from "@niftygifty/types";
import { useTheme } from "@/lib/theme";

interface PersonFilterChipsProps {
  chips: GiftPersonChip[];
  totalCount: number;
  selected: GiftPersonFilter;
  onSelect: (filter: GiftPersonFilter) => void;
}

const MIN_TOUCH_TARGET = 44;

export function PersonFilterChips({ chips, totalCount, selected, onSelect }: PersonFilterChipsProps) {
  const { colors } = useTheme();

  const renderChip = (
    key: string,
    label: string,
    count: number,
    isSelected: boolean,
    onPress: () => void,
    initials?: string
  ) => (
    <TouchableOpacity
      key={key}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected }}
      accessibilityLabel={`${label}, ${count} ${count === 1 ? "gift" : "gifts"}`}
      style={{
        minHeight: MIN_TOUCH_TARGET,
        minWidth: MIN_TOUCH_TARGET,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingHorizontal: 12,
        borderRadius: MIN_TOUCH_TARGET / 2,
        borderWidth: 2,
        borderColor: isSelected ? colors.primary : "transparent",
        backgroundColor: isSelected ? colors.primary : colors.surfaceSecondary,
      }}
    >
      {initials ? (
        <View
          style={{
            width: 28,
            height: 28,
            borderRadius: 14,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: isSelected ? "rgba(255,255,255,0.25)" : colors.border,
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: "700", color: isSelected ? colors.textInverse : colors.text }}>
            {initials}
          </Text>
        </View>
      ) : null}
      <Text
        numberOfLines={1}
        style={{
          maxWidth: 140,
          fontSize: 14,
          fontWeight: isSelected ? "700" : "500",
          color: isSelected ? colors.textInverse : colors.text,
        }}
      >
        {label}
      </Text>
      <Text style={{ fontSize: 13, color: isSelected ? colors.textInverse : colors.muted }}>{count}</Text>
    </TouchableOpacity>
  );

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      accessibilityLabel="Filter gifts by person"
      contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}
      style={{ flexGrow: 0 }}
    >
      {renderChip("all", "All", totalCount, selected === null, () => onSelect(null))}
      {chips.map((chip) => {
        const isSelected = chip.key === selected;
        return renderChip(
          String(chip.key),
          chip.name,
          chip.count,
          isSelected,
          () => onSelect(isSelected ? null : chip.key),
          chip.initials
        );
      })}
    </ScrollView>
  );
}
