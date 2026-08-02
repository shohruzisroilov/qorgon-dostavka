/**
 * Analitika blokining BRAUZERGA bog'liq qismi.
 *
 * Sof mantiq (`toCsv`, `describePeriod`, `matchesSearch`) `@qorgon/shared`
 * da — u yerda sinaladi va server tomonda ham ishlatilishi mumkin.
 * Bu yerda faqat DOM kerak bo'ladigan narsa qoladi.
 */

/**
 * CSV ni fayl sifatida yuklab beradi.
 *
 * Boshidagi BOM (`﻿`) SHART: usiz Excel faylni Windows-1251 deb
 * o'qiydi va o'zbekcha `o'`, `g'` belgilarini buzadi.
 */
export function downloadCsv(fileName: string, csv: string): void {
  const blob = new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();

  URL.revokeObjectURL(url);
}
