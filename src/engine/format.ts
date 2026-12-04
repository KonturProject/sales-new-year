/** Число для показа: дробное с запятой («1,5»), целое без «,0». */
export const ruNum = (n: number): string => String(n).replace('.', ',');

const NBSP = '\u00a0';

/** Рубли для показа: «12 500», «12 500,50», минус «−»; разделитель тысяч — неразрывный пробел. */
export function rubNumber(kop: number): string {
  const abs = Math.abs(Math.round(kop));
  const rub = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  const cents = abs % 100;
  return (kop < 0 ? '−' : '') + rub + (cents ? ',' + String(cents).padStart(2, '0') : '');
}

export const formatRub = (kop: number): string => rubNumber(kop) + NBSP + '₽';

/** Рубли для поля ввода — без разделителей, обратное к `parseRub`: «12500», «12500,50». */
export function rubInput(kop: number): string {
  const cents = kop % 100;
  return String(Math.floor(kop / 100)) + (cents ? ',' + String(cents).padStart(2, '0') : '');
}

/** Одно предупреждение для всех полей суммы (решение владельца 04.12). */
export const RUB_HINT = 'Сумму вносите целой строкой, без пробелов: 12500 или 12500,50';

/**
 * Сумма «целой строкой» в копейках: цифры и до двух знаков после запятой или точки.
 * Пробелы по краям убираются, любой пробел внутри, буква или знак — `null`. Пределы проверяет вызывающий.
 */
export function parseRub(input: string): number | null {
  const m = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(input.trim());
  if (!m) return null;
  const kop = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(kop) ? kop : null;
}

/** Форма слова для числа: 1 конфета, 2 конфеты, 5 конфет. */
export function plural(n: number, forms: [string, string, string]): string {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b === 1) return forms[0];
  if (b >= 2 && b <= 4) return forms[1];
  return forms[2];
}
