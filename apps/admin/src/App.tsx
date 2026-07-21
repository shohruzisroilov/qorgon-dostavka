import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App as AntApp, ConfigProvider, theme } from 'antd';
import uzUZ from 'antd/locale/uz_UZ';
import { AuthProvider, useAuth } from './AuthContext';
import { LoginScreen } from './LoginScreen';
import AdminApp from './screens/AdminApp';
import './login.css';
import './admin.css';

/**
 * react-query mijozi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Sozlamalar nega shunday
 *
 *  `retry: 1` — sukut bo'yicha 3 marta qayta uriniladi. Admin paneli
 *  uchun bu ortiqcha: xato bo'lsa admin buni DARHOL bilishi kerak,
 *  uch marta kutib o'tirmasdan. Bitta qayta urinish tarmoqning
 *  qisqa uzilishini yopadi.
 *
 *  `refetchOnWindowFocus` — YOQIQ (sukut). Admin boshqa oynaga o'tib
 *  qaytganda ro'yxat o'zi yangilanadi; buyurtma holati tez
 *  o'zgaradigan ma'lumot va eskisini ko'rsatish chalg'itadi.
 *
 *  `staleTime: 10s` — shu vaqt ichida takroriy so'rov yuborilmaydi.
 *  Tab almashtirilganda har safar serverga bormaslik uchun, lekin
 *  ma'lumot sezilarli eskirmasligi uchun ham qisqa.
 * ══════════════════════════════════════════════════════════════════════
 */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 10_000,
    },
  },
});

/**
 * Admin sayti ildizi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Marshrutlash YO'Q — ataylab
 *
 *  Butun sayt bitta ekran: sessiya bo'lmasa kirish formasi, bo'lsa
 *  panel. Panel ichidagi navigatsiya tab'lar orqali va u URL'ga
 *  chiqmaydi.
 *
 *  Router qo'shish mumkin edi, lekin u hozircha faqat qo'shimcha
 *  qatlam bo'lardi: chuqur havola (deep link) kerak bo'lgan holat yo'q
 *  — admin panelga havola yuborilmaydi, unga kiriladi.
 * ══════════════════════════════════════════════════════════════════════
 */
function Root() {
  const { session, loading } = useAuth();

  // Sessiya localStorage'dan o'qilguncha kirish formasini ko'rsatmaymiz
  // — aks holda allaqachon kirgan foydalanuvchi bir lahzaga login
  // ekranini ko'rib, "chiqib ketdimmi?" deb o'ylardi.
  if (loading) {
    return (
      <div className="login-page">
        <p className="login-loading">Yuklanmoqda…</p>
      </div>
    );
  }

  if (!session) return <LoginScreen />;

  return <AdminApp />;
}

/**
 * Ant Design mavzusi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega `darkAlgorithm`
 *
 *  Admin paneli allaqachon qorong'i uslubda (`admin.css`). Yorug'
 *  AntD komponentlarini qorong'i fonga qo'yish ko'zni qamashtiradi va
 *  ikkita bir-biriga yopishmaydigan uslub hosil qiladi.
 *
 *  Ranglar `admin.css` dagi CSS o'zgaruvchilari bilan bir xil
 *  qiymatlarga sozlangan — shunda AntD tugmasi bilan mavjud tugma
 *  yonma-yon turganda farq sezilmaydi.
 * ══════════════════════════════════════════════════════════════════════
 */
const antTheme = {
  algorithm: theme.darkAlgorithm,
  token: {
    colorPrimary: '#1e88e5',
    colorSuccess: '#10b981',
    colorError: '#ef4444',
    colorWarning: '#f59e0b',
    colorBgBase: '#08090a',
    colorBgContainer: '#12141a',
    colorBorder: '#222634',
    colorTextBase: '#f8fafc',
    borderRadius: 8,
    fontFamily:
      "Inter, system-ui, -apple-system, sans-serif",
  },
};

export default function App() {
  return (
    <ConfigProvider theme={antTheme} locale={uzUZ}>
      {/* `AntApp` — `message`/`notification`/`modal` ni React
          kontekstidan ishlatish uchun. Statik `message.success()`
          chaqiruvi ConfigProvider mavzusini KO'RMAYDI va yorug'
          uslubda chiqadi. */}
      <AntApp>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <Root />
          </AuthProvider>
        </QueryClientProvider>
      </AntApp>
    </ConfigProvider>
  );
}
