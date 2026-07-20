import type useAppState from '../hooks/useAppState';

/**
 * `useAppState` qaytaradigan shakl.
 *
 * Marshrut komponentlari uni prop sifatida oladi — hook'ni har birida
 * qayta chaqirish holatning bir nechta mustaqil nusxasini yaratardi.
 */
export type AppState = ReturnType<typeof useAppState>;
