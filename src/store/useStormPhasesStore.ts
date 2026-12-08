import { create } from 'zustand';
import { findPhase, parseStormPhases, phaseCircleRadius, type StormPhase, type StormPhasesFile, type StormProfile, type StormProfileId } from '../domain/stormPhases';

interface StormPhasesState {
  file: StormPhasesFile | null;
  profileId: StormProfileId;
  /** Файл не найден или не прошёл проверку — фазы недоступны, радиус задаётся вручную. */
  error: string | null;
  setProfile: (id: StormProfileId) => void;
}

export const useStormPhasesStore = create<StormPhasesState>()((set) => ({
  file: null,
  profileId: 'competitive',
  error: null,
  setProfile: (profileId) => set({ profileId }),
}));

export const STORM_PHASES_URL = `${import.meta.env.BASE_URL}data/storm-phases.json`;

/** Грузит public/data/storm-phases.json (его собирает `npm run sync:game`). Ошибка — в `error`, без исключений. */
export async function loadStormPhases(fetchFn: typeof fetch = fetch, url: string = STORM_PHASES_URL): Promise<void> {
  try {
    const res = await fetchFn(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    useStormPhasesStore.setState({ file: parseStormPhases(await res.json()), error: null });
  } catch (e) {
    useStormPhasesStore.setState({ file: null, error: `Фазы шторма не загружены: ${e instanceof Error ? e.message : String(e)}` });
  }
}

export function activeStormProfile(st = useStormPhasesStore.getState()): StormProfile | undefined {
  return st.file?.profiles.find((p) => p.id === st.profileId) ?? st.file?.profiles[0];
}

/** Фаза активного профиля (или undefined, если данных нет). */
export const activeStormPhase = (n: number): StormPhase | undefined => findPhase(activeStormProfile(), n);

/** Радиус круга для фазы по игровым данным; без данных — undefined (вызывающий берёт значение по умолчанию). */
export function stormRadiusFor(n: number): number | undefined {
  const p = activeStormPhase(n);
  return p && phaseCircleRadius(p);
}
