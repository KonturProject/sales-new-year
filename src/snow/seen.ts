const KEY = 'snowFinalsSeen';

/** Какие финалы недели этот браузер уже видел (ключи `finalKey`); без доступа к хранилищу — только до перезагрузки. */
export function seenFinals(storage: Pick<Storage, 'getItem' | 'setItem'>): { keys(): Set<string>; add(key: string): void } {
  let seen = new Set<string>();
  try {
    const raw: unknown = JSON.parse(storage.getItem(KEY) ?? '[]');
    if (Array.isArray(raw)) seen = new Set(raw.filter((k): k is string => typeof k === 'string'));
  } catch { /* битая запись или приватное окно — с чистого листа */ }
  return {
    keys: () => new Set(seen),
    add(key) {
      seen.add(key);
      try { storage.setItem(KEY, JSON.stringify([...seen])); } catch { /* приватное окно */ }
    },
  };
}
