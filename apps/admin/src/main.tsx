/**
 * antd v5 + React 19 moslik yamog'i.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  BU IMPORT BIRINCHI TURISHI SHART
 *
 *  antd v5 rasman React 16–18 ni qo'llab-quvvatlaydi. React 19 da uning
 *  STATIK metodlari (`Modal.confirm`, `message.success`,
 *  `notification.open`) JIMGINA ISHLAMAYDI: hech narsa ko'rinmaydi,
 *  faqat konsolga ogohlantirish tushadi.
 *
 *  Bu shu loyihada allaqachon bir marta zarar keltirgan: "mahallani
 *  o'chirish" tugmasi ishlamay qolgan edi, chunki tasdiqlash oynasi
 *  umuman chizilmasdi va `onOk` hech qachon chaqirilmasdi.
 *
 *  Chaqiruv joylari `App.useApp()` ga o'tkazildi, lekin bu yamoq
 *  KELAJAK uchun kerak: kimdir odatiga ko'ra `message.success()` deb
 *  yozsa, u jimgina yo'qolib ketmasin.
 * ══════════════════════════════════════════════════════════════════════
 */
import '@ant-design/v5-patch-for-react-19';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import '@qorgon/design/tokens.css';

const root = document.getElementById('root');
if (!root) throw new Error('#root topilmadi');

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
