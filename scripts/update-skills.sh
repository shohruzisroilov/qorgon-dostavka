#!/usr/bin/env bash
#
# Vendored Claude Code skillarini manba repolardan yangilaydi.
#
# Skillar ikkala ilovada (mini-app va admin) nusxada turadi, chunki ular
# katalogga bog'langan: Claude ularni faqat o'sha ilova fayllari ustida
# ishlayotganda tanlaydi. Shu sababli ikkalasi ham bir vaqtda yangilanadi —
# aks holda ular bir-biridan uzoqlashadi.
#
# Ishlatish:
#   scripts/update-skills.sh
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

APPS=(mini-app admin)

echo "==> anthropics/skills klonlanmoqda (faqat frontend-design)"
git clone --depth 1 --filter=blob:none --sparse \
  https://github.com/anthropics/skills.git "$TMP/anthropic" >/dev/null 2>&1
git -C "$TMP/anthropic" sparse-checkout set skills/frontend-design >/dev/null

echo "==> nextlevelbuilder/ui-ux-pro-max-skill klonlanmoqda"
git clone --depth 1 \
  https://github.com/nextlevelbuilder/ui-ux-pro-max-skill.git "$TMP/uiux" >/dev/null 2>&1

FD_SRC="$TMP/anthropic/skills/frontend-design"
UX_SRC="$TMP/uiux/.claude/skills/ui-ux-pro-max"

for src in "$FD_SRC" "$UX_SRC"; do
  if [[ ! -d "$src" ]]; then
    echo "XATO: manba topilmadi — $src" >&2
    echo "Manba repo tuzilishi o'zgargan bo'lishi mumkin." >&2
    exit 1
  fi
done

# ui-ux-pro-max skill papkasida o'z litsenziyasi yo'q — repo ildizidan olamiz,
# chunki uchinchi tomon kodini litsenziyasiz saqlash mumkin emas.
cp "$TMP/uiux/LICENSE" "$UX_SRC/LICENSE"

for app in "${APPS[@]}"; do
  dest="$ROOT/apps/$app/.claude/skills"
  mkdir -p "$dest"

  # README qo'lda yozilgan — uni saqlab qolamiz.
  rm -rf "$dest/frontend-design" "$dest/ui-ux-pro-max"
  cp -r "$FD_SRC" "$dest/frontend-design"
  cp -r "$UX_SRC" "$dest/ui-ux-pro-max"

  # Python skriptlari ishga tushganda hosil bo'ladigan cache commit qilinmaydi.
  find "$dest" -name '__pycache__' -type d -prune -exec rm -rf {} + 2>/dev/null || true

  echo "==> apps/$app/.claude/skills yangilandi"
done

echo
echo "Olingan versiyalar:"
printf '  anthropics/skills        @ %s\n' "$(git -C "$TMP/anthropic" rev-parse HEAD)"
printf '  ui-ux-pro-max-skill      @ %s\n' "$(git -C "$TMP/uiux" rev-parse HEAD)"
echo
echo "Shu hash'larni README fayllaridagi 'Olingan versiya' bo'limiga yozing:"
for app in "${APPS[@]}"; do
  echo "  apps/$app/.claude/skills/README.md"
done
