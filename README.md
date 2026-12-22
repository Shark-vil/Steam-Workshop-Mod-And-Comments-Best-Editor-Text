# Steam Workshop Editor Tools

A userscript that adds BBCode formatting and a live preview to Steam Workshop descriptions, Workshop comments, Workshop discussion replies, and Steam profile comments. It also improves selection handling, list creation, and link insertion in the existing Steam group announcement toolbar.

## Install

Install Tampermonkey for your browser using the links below. You can also use Violentmonkey.

| Browser | Tampermonkey |
| --- | --- |
| <img src="https://raw.githubusercontent.com/alrra/browser-logos/main/src/chrome/chrome_32x32.png" width="20" height="20" alt=""> Chrome | [Chrome Web Store](https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo) |
| <img src="https://raw.githubusercontent.com/alrra/browser-logos/main/src/edge/edge_32x32.png" width="20" height="20" alt=""> Microsoft Edge | [Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/iikmkjmpaadaobahmlepeloendndfphd) |
| <img src="https://raw.githubusercontent.com/alrra/browser-logos/main/src/firefox/firefox_32x32.png" width="20" height="20" alt=""> Firefox | [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/tampermonkey/) |
| <img src="https://raw.githubusercontent.com/alrra/browser-logos/main/src/opera/opera_32x32.png" width="20" height="20" alt=""> Opera | [Opera Add-ons](https://addons.opera.com/en/extensions/details/tampermonkey-beta/) |
| <img src="https://raw.githubusercontent.com/alrra/browser-logos/main/src/safari/safari_32x32.png" width="20" height="20" alt=""> Safari | [App Store](https://apps.apple.com/app/tampermonkey/id6738342400) |

1. Install a userscript manager.
2. Open [steam-workshop-editor.user.js](https://raw.githubusercontent.com/Shark-vil/Steam-Workshop-Mod-And-Comments-Best-Editor-Text/master/steam-workshop-editor.user.js) and confirm the installation.
3. Reload Steam Community and open a supported editor.

Use **Ctrl/Cmd+B**, **I**, **U**, or **K** for bold, italic, underline, or links. Comment editors offer a smaller set of formatting options.

Hover over **☷**, **H**, or **⋯** to open lists, headings, or additional actions on the formatting toolbar. You can also tap the buttons or activate them with the keyboard. Select text in a Workshop description to open the floating toolbar with the same groups.

## Versions

The userscript manager checks GitHub for updates using the script's `@version` field. [Git tags](https://github.com/Shark-vil/Steam-Workshop-Mod-And-Comments-Best-Editor-Text/tags) mark published versions.

- **1.5.2** — Workshop comments, profile comments, and discussion replies now use only the fixed formatting toolbar.
- **1.5.1** — Dropdowns now fit their contents and open beneath their buttons.
- **1.5.0** — Grouped lists, headings, and additional actions in dropdowns on the main and floating toolbars.
- **1.4.1** — Fixed premature closing when moving the pointer from **⋯** to the additional formatting icons.
- **1.4.0** — Switched to icon toolbars and centered the compact floating toolbar. Additional actions are available under **⋯**.
- **1.3.0** — Added formatting and local preview for Workshop discussion replies.
- **1.2.0** — Added a floating selection toolbar and grouped formatting menus. Moved the description preview below the editor.
- **1.1.0** — Added profile comment tools and a compact, Steam-style toolbar.
- **1.0.1** — Added GitHub update metadata and installation instructions.
- **1.0.0** — Initial userscript.

