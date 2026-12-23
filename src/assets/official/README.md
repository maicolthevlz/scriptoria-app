# Scriptoria official visual assets

This directory is the editable/archive layer. It is intentionally outside Angular's served `public/` tree.

```text
official/
├─ mascots/
│  ├─ luma/
│  │  ├─ masters/*.svg
│  │  └─ exports/png/*.png
│  └─ folio/
│     ├─ masters/*.svg
│     └─ exports/png/*.png
└─ items/
   ├─ masters/*.svg
   └─ exports/png/*.png
```

Runtime derivatives live in `public/assets/scriptoria/official/`:

- mascots: transparent WebP at 160 and 320 px;
- items: transparent WebP at 96 and 192 px.

Angular loads only the size requested by `srcset`. None of these files depends on
`Mascota y assets Scriptoria (1)` or the Codex generation directory.

Regenerate the 20 vector item masters with:

```powershell
node tools/assets/generate-official-items.mjs
```

Mascot SVG masters are color-vector traces of the approved transparent final PNGs.
Do not regenerate a mascot from a text-only prompt: always include its approved
`idle-front` source as the visual identity reference.
