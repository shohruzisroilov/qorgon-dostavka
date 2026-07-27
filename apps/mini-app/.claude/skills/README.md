# Skills — mini-app

Bu papkadagi skillar **tashqi loyihalardan olingan** (vendored). Ular qo'lda
tahrirlanmaydi — o'zgartirish kerak bo'lsa, manba repoda qiling yoki quyidagi
buyruq bilan yangilang.

Skillar shu papkada turgani uchun `apps/mini-app/` ostidagi fayllar ustida
ishlaganda avtomatik shu ilovaga bog'lanadi (`apps/mini-app:ui-ux-pro-max`
ko'rinishida chaqiriladi).

| Skill | Manba | Litsenziya |
|---|---|---|
| `frontend-design` | [anthropics/skills](https://github.com/anthropics/skills/tree/main/skills/frontend-design) — `skills/frontend-design` | Apache-2.0 (`LICENSE.txt`) |
| `ui-ux-pro-max` | [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) — `.claude/skills/ui-ux-pro-max` | MIT (`LICENSE`) |

## Olingan versiya

Nusxa olingan sana: **2026-07-27**

- `anthropics/skills` @ `b29e7cf65e5cb78a5ac33d582270551bc74a14eb`
- `ui-ux-pro-max-skill` @ `3b5df7547964f0cb3424de74cff55b69039250d3` (v2.11.0)

## Yangilash

```bash
scripts/update-skills.sh
```

Skript ikkala repodan yangi nusxa oladi va `apps/mini-app` hamda `apps/admin`
ostidagi papkalarni almashtiradi.

## Talablar

`ui-ux-pro-max` qidiruv skripti **Python 3** talab qiladi (tashqi paket
kerak emas — faqat standart kutubxona):

```bash
python3 apps/mini-app/.claude/skills/ui-ux-pro-max/scripts/search.py "<so'rov>" --domain ux
```
