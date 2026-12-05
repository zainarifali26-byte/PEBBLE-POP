// Progress is saved on this device only (localStorage). No account, nothing sent anywhere.
import { storage } from "../crazy.js";
const KEY = "pebblepop.v1";

export function defaults() {
  return {
    stars: [],
    best: [],
    unlocked: 1,
    coins: 150,
    boosters: { hammer: 3, breath: 2, shuffle: 2 },
    skin: "mint",
    owned: ["mint"],
    settings: { sound: true, music: true, vibrate: true, reduce: false },
    daily: { last: "", streak: 0 },
    seenTips: [],
    stats: { played: 0, won: 0 },
    creator: false,
  };
}

export function load() {
  const d = defaults();
  try {
    const raw = JSON.parse(storage.getItem(KEY) || "null");
    if (!raw || typeof raw !== "object") return d;
    return {
      ...d,
      ...raw,
      boosters: { ...d.boosters, ...raw.boosters },
      settings: { ...d.settings, ...raw.settings },
      daily: { ...d.daily, ...raw.daily },
      stats: { ...d.stats, ...raw.stats },
    };
  } catch {
    return d;
  }
}

export function save(data) {
  try {
    storage.setItem(KEY, JSON.stringify(data));
  } catch {
    /* private mode or full storage: the game still plays, it just cannot remember */
  }
}

export function reset() {
  try {
    storage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
  return defaults();
}

/** Today's date as YYYY-MM-DD in local time. */
export function today(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
