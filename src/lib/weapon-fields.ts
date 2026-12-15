/* ============================================================================
   WWN — нормализация полей оружия и брони, общая для импорта мода и админки.
   ============================================================================ */

const SENTINEL_10000 = 10000;
const SENTINEL_10000_RADIUS = 100;

function normalizeNear10000(value: number | undefined): number | undefined {
  if (value === undefined) return undefined;
  if (value < 0) return 0;
  if (
    value >= SENTINEL_10000 - SENTINEL_10000_RADIUS &&
    value <= SENTINEL_10000 + SENTINEL_10000_RADIUS
  ) {
    return Math.max(0, value - SENTINEL_10000);
  }
  return value;
}

/**
 * Броня: значения около 10000 в моде служат служебным маркером. Показываем
 * остаток, отрицательные значения приводим к нулю.
 */
export function normalizeArmourValue(value: number | undefined): number | undefined {
  return normalizeNear10000(value);
}

/**
 * Бронебойность: значения около 10000 в моде служат маркером «игнорировать
 * броню». Показываем остаток, отрицательные значения приводим к нулю.
 */
export function normalizeArmourIgnoreAmount(value: number | undefined): number | undefined {
  return normalizeNear10000(value);
}

const WEAPON_NAME_EN: Record<string, string> = {
  Артиллерия: "Artillery",
  "Артиллерийская дальнобойная гаубица": "Long-range artillery howitzer",
  ПВО: "AA",
  Лазер: "Laser",
  Плазма: "Plasma",
  Бластер: "Blaster",
  Ракеты: "Missiles",
};

/** Ожидаемое английское название орудия по русскому; undefined — нет правила. */
export function expectedWeaponEnglishName(ru: string): string | undefined {
  const direct = WEAPON_NAME_EN[ru];
  if (direct) return direct;
  const numbered = /^Орудие (\d+)$/.exec(ru);
  return numbered?.[1] ? `Weapon ${numbered[1]}` : undefined;
}

/** Приводит английское название орудия в соответствие с русским. */
export function normalizeWeaponName<T extends { ru: string; en?: string }>(name: T): T {
  const expected = expectedWeaponEnglishName(name.ru);
  return expected && expected !== name.en ? { ...name, en: expected } : name;
}
