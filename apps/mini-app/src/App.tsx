import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ErrorState, Screen, Skeleton } from '@qorgon/design';
import { AuthProvider, useAuth } from './context/AuthContext';
import { MiniAppRoutes } from './app/MiniAppRoutes';

/**
 * react-query mijozi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Mahalladagi mobil internet uchun sozlangan
 *
 *  `retry: 2` — admin panelidan ko'ra ko'proq. Mijoz telefonda va
 *  ulanish qisqa muddatga uzilishi odatiy hol; uch marta kutgandan
 *  ko'ra jimgina qayta urinish yaxshiroq.
 *
 *  `staleTime: 15s` — buyurtma holati real-time orqali ham keladi,
 *  shuning uchun so'rovni tez-tez takrorlash shart emas. Muhim
 *  o'zgarish WebSocket orqali kelib, kesh'ni darhol yangilaydi.
 * ══════════════════════════════════════════════════════════════════════
 */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      staleTime: 15_000,
      refetchOnWindowFocus: true,
      networkMode: 'always',
    },
  },
});

/**
 * Ilova ildizi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Admin paneli BU YERDA EMAS
 *
 *  U alohida saytga chiqarildi (`apps/admin`, `admin.<domen>`) va
 *  login/parol bilan ochiladi. Ilgari u shu ilova ichida `/admin`
 *  yo'lida, lazy chunk sifatida yashardi.
 *
 *  Shuning uchun bu yerda ADMIN/SUPER_ADMIN uchun hech qanday shart
 *  yo'q: bu rollar Telegram mini-app'ga umuman kirmaydi. Agar admin
 *  ayni paytda mijoz ham bo'lsa, u mijoz roli bilan oddiy
 *  foydalanuvchi sifatida kiradi.
 * ══════════════════════════════════════════════════════════════════════
 */
function Root() {
  const { session, loading, error } = useAuth();

  // Sessiya tiklanayotganda ham skeleton — bo'sh oq ekran "ilova
  // qotib qoldi" degan taassurot beradi.
  if (loading) {
    return (
      <Screen>
        <Skeleton width="55%" height={28} />
        <Skeleton height={140} radius={12} />
        <Skeleton height={140} radius={12} />
      </Screen>
    );
  }

  if (!session) {
    // Server aniq sabab qaytargan bo'lsa (masalan "Siz bloklangansiz.
    // Mahalla administratoriga murojaat qiling.") — uni ko'rsatamiz.
    // Aks holda umumiy maslahat.
    return (
      <Screen>
        <ErrorState
          title={error ? 'Kirish cheklangan' : 'Kirish amalga oshmadi'}
          description={
            error ??
            'Ilovani Telegram orqali oching. Muammo takrorlansa, botni qayta ishga tushiring.'
          }
          onRetry={() => window.location.reload()}
        />
      </Screen>
    );
  }

  return <MiniAppRoutes />;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Root />
      </AuthProvider>
    </QueryClientProvider>
  );
}
