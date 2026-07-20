import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';

// Tokenlar va komponent uslublari — ilova uslublaridan OLDIN, shunda
// ekranlar kerak bo'lganda ularni ustidan yoza oladi.
import '@qorgon/design/tokens.css';
import '@qorgon/design/components.css';
import './index.css';

import { initTelegram } from './telegram/telegram';
import App from './App.tsx';

// React ishga tushishidan oldin: mavzu va safe-area tokenlari
// qo'yiladi, aks holda birinchi kadr noto'g'ri rangda chizilardi.
initTelegram();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/*
      `BrowserRouter`, `HashRouter` emas.

      Telegram mini-app ishga tushirish parametrlarini URL fragmentida
      beradi (`#tgWebAppData=...`). `HashRouter` aynan o'sha fragmentni
      egallaydi va SDK bilan to'qnashadi. Qo'shimcha: `/admin` toza
      URL bo'lib qoladi.

      Buning evazi: host SPA fallback berishi SHART — har qanday yo'l
      `index.html` ga tushishi kerak, aks holda `/admin` to'g'ridan-to'g'ri
      ochilganda 404 chiqadi (`infra/nginx.conf`).
    */}
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
