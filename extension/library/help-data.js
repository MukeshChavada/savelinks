/**
 * Structured, user-friendly English Help Guide data for SaveLinks.
 */

export const HELP_SECTIONS = [
  {
    id: 'quickstart',
    tabLabel: '🚀 Quick Start',
    title: 'Welcome to SaveLinks — Quick Start in 3 Steps',
    intro: 'SaveLinks turns any webpage, YouTube video, reel, PDF, image, or audio link into a lightweight visual library with a built-in Next/Prev browser player—so you never waste hard drive space or lose links again.',
    cards: [
      {
        badge: 'Step 1 • Save',
        title: 'Save Any Link With a Visual Cover',
        body: 'Click the SaveLinks extension icon on any webpage. It grabs the page title and thumbnail automatically—or click 📷 Screen / ✂️ Crop to capture the exact frame you want. Add optional Backup/Mirror URLs if a link might expire later.'
      },
      {
        badge: 'Step 2 • Organize',
        title: 'Manage Like Real Folders',
        body: 'Click 🗂 Library to open your full visual workspace. Create nested folders and subfolders, drag-and-drop cards onto folders, search by title/URL/notes, or use ☑️ Select to move or play multiple links at once.'
      },
      {
        badge: 'Step 3 • Play',
        title: 'Browse Hands-Free With the Link Player',
        body: 'Click ▶ Play Folder (in Popup or Library) to open a real browser tab with a Floating Control Bar. Step through every saved link using ⏮ Prev and Next ⏭—even on sites that block embedded players!'
      },
      {
        badge: 'Safety Tip',
        title: 'Turn On Automatic PC or Google Drive Backups',
        body: 'Go to ⚙️ Settings & Backup → 💾 Backup & History to choose a PC folder or connect Google Drive. Even your Private & Ghost Vault links are automatically encrypted (AES-256-GCM) inside every backup!'
      }
    ]
  },
  {
    id: 'saving',
    tabLabel: '🔖 Saving & Cropping',
    title: 'How Saving, Thumbnail Capture & Smart Dedupe Work',
    intro: 'Every saved thumbnail is compressed locally into IndexedDB so external social-media image links never expire.',
    cards: [
      {
        badge: '✨ Auto',
        title: 'Auto Thumbnail Detection',
        body: 'Automatically extracts YouTube thumbnails, og:image previews, video posters, or the largest image on the page and saves a crisp compressed copy locally.'
      },
      {
        badge: '📷 Screen',
        title: 'Full Visible Screen Capture',
        body: 'Captures everything currently visible in your browser tab in one click—useful when a page blocks or lacks preview metadata.'
      },
      {
        badge: '✂️ Crop (Alt+Shift+S)',
        title: 'Interactive Page Cropper',
        body: 'Freezes the current tab so moving videos pause cleanly. Pick an aspect ratio (16:9, 4:3, 1:1, 9:16 Reels, or Free), drag a box, adjust corners, and hit Enter or ✓ Use Crop to save straight into any folder.'
      },
      {
        badge: '⚠️ Duplicate Alert',
        title: 'Smart Duplicate Detector',
        body: 'Automatically strips tracking junk (utm_*, fbclid, gclid, si, ref) and matches YouTube watch / youtu.be / Shorts links. If already saved, choose "Update Image / Mirrors" instead of creating clutter—or click "Save Copy" if intentional.'
      },
      {
        badge: '🎥 Media Sources',
        title: 'Detected Stream & File Chips',
        body: 'Scans the active page for <video>, <audio>, .m3u8, .mp4, .pdf, or embedded players and shows clickable chips in the Popup to attach them as Backup Mirrors with one click.'
      },
      {
        badge: 'Right-Click Menu',
        title: 'Instant Context Menu Saving',
        body: 'Right-click on any webpage, link, or image to save directly to your last used folder (with a subtle bottom-right toast confirmation) or launch the Page Cropper.'
      }
    ]
  },
  {
    id: 'player',
    tabLabel: '▶ Link Player & Mirrors',
    title: 'Built-In Link Player & Backup Mirror Switching',
    intro: 'Because the Link Player navigates a real browser tab, no website can block playback with iframe restrictions, and your existing browser logins keep working.',
    cards: [
      {
        badge: '▶ Play Folder / ▶ Play',
        title: 'Start a Folder Queue',
        body: 'Click ▶ Play Folder to start from item 1, or click any card image / ▶ Play button to jump into the queue right from that item.'
      },
      {
        badge: '⏮ Prev / Next ⏭',
        title: 'Step Through Links One by One',
        body: 'Use the Floating Bar on the webpage, the top banner in Popup/Library, or press Alt+Shift+Left / Alt+Shift+Right from anywhere in the browser.'
      },
      {
        badge: '↻ Mirrors',
        title: 'Switch or Add Backup Links',
        body: 'If a primary link goes down, click ↻ Mirrors on the Floating Bar (or press Alt+Shift+M) to switch to a working backup URL—or add a new mirror right inside the bar.'
      },
      {
        badge: '⚠ Flag Broken',
        title: 'Mark Dead Links',
        body: 'Flags the currently active primary or mirror URL as broken. SaveLinks automatically skips broken mirrors when cycling to the next working mirror.'
      },
      {
        badge: '⋮⋮ • − • 🔁',
        title: 'Drag, Minimize & Loop Controls',
        body: 'Drag the Floating Bar anywhere using ⋮⋮ (position persists across websites). Click − to shrink it into a tiny pill while watching videos, or toggle 🔁 to loop back to #1 at the end.'
      },
      {
        badge: '☑️ + ▶ Play Selected',
        title: 'Custom Selection Playlist',
        body: 'Enable ☑️ Select in Library, tick whichever links you want right now, and click ▶ Play Selected to play only those chosen items.'
      }
    ]
  },
  {
    id: 'library',
    tabLabel: '🗂 Folders & Library',
    title: 'Organizing Folders, Views & Editing Links',
    intro: 'Designed to feel as quick and familiar as browsing folders on your desktop.',
    cards: [
      {
        badge: '📁 Nested Folders',
        title: 'Folders, Subfolders & Drag-and-Drop',
        body: 'Hover any sidebar folder to click + (New Subfolder), ✎ (Rename/Move), or 🗑 (Delete—links inside safely move up to the parent folder or Inbox). Drag any card onto a sidebar folder to move it!'
      },
      {
        badge: 'Subfolder Chips',
        title: 'Quick Child-Folder Strip',
        body: 'Opening a folder that contains subfolders automatically shows horizontal quick-jump chips right below the search bar.'
      },
      {
        badge: '⊞ / ☰ / ≡',
        title: 'Grid, List & Compact Views',
        body: 'Switch between visual Thumbnail Cards (⊞), Horizontal Detail Rows (☰), and ultra-dense Compact Rows (≡) when browsing hundreds of links.'
      },
      {
        badge: '☑️ Select Mode',
        title: 'Multi-Select Bulk Actions',
        body: 'Hover any card to tick its checkbox (or click ☑️ Select) to bulk-play, bulk-move to another folder, toggle Vault privacy, or bulk-delete.'
      },
      {
        badge: 'Ctrl + V Paste',
        title: 'Paste Screenshots in Edit Modal',
        body: 'Click ✎ on any link card to edit its title, folder, mirror URLs, tags, or notes—and press Ctrl+V right inside the modal to replace its cover image from your clipboard!'
      },
      {
        badge: '🌗 Theme',
        title: 'Dark & Light Mode',
        body: 'Click 🌗 in the bottom-left corner of the Library sidebar anytime to switch between Dark and Light themes.'
      }
    ]
  },
  {
    id: 'privacy',
    tabLabel: '🔒 Privacy & Vaults',
    title: 'Private Vault, Recovery Keys & Panic Lock',
    intro: 'Protect sensitive links locally with salted SHA-256 PIN hashing—and never lose locked items thanks to Recovery Keys.',
    cards: [
      {
        badge: '🔒 Private Vault',
        title: 'PIN-Protected Hidden Section',
        body: 'Set a 4–8 digit PIN in ⚙️ Settings → Vault & Stealth. While locked, private links are completely excluded from All Links, search results, duplicate checks, folder counts, and Link Player.'
      },
      {
        badge: '🔑 Recovery Key',
        title: 'Never Get Locked Out of Your Data',
        body: 'Whenever you create or reset a PIN, you receive a 12-character Recovery Key (SL-XXXX-XXXX-XXXX). Save it safely—if you ever forget your PIN, click "Forgot PIN? Recover with Recovery Key" to reset your PIN with zero data loss.'
      },
      {
        badge: '🎭 Stealth Disguise',
        title: 'Custom Vault Name & Icon',
        body: 'Rename your sidebar Vault button in Settings (e.g., to "🗄️ Archive" or "📝 Notes") so casual onlookers never suspect a locked vault.'
      },
      {
        badge: '⚡ Auto-Vault Rules',
        title: 'Automatic Domain & Keyword Locking',
        body: 'Add keywords (like banking, confidential) or domains in ⚙️ Settings → Smart Rules. Matching links are automatically marked private when saved.'
      },
      {
        badge: '🚨 Panic Lock',
        title: 'Instant Lock (Alt+L or Esc × 2)',
        body: 'Press Alt+L or quickly double-tap Esc in Library (or click 🔒 Lock Vault) to immediately lock all vaults, hide private items, and stop any private Link Player tab.'
      }
    ],
    hiddenNote: {
      summary: '👻 Advanced Stealth: How the 2nd-Level Hidden Vault ("More Private") Works',
      body: 'Inside Settings → Vault & Stealth, you can enable an invisible 2nd-level Ghost Vault with zero buttons on screen. Type your separate Ghost Passcode directly into the Library Search bar and press Enter to unlock it silently (wrong codes show no error). It also has its own Recovery Key inside Settings, stays hidden even when the regular Private Vault is unlocked, and locks immediately on Panic Lock or browser close.'
    }
  },
  {
    id: 'backups',
    tabLabel: '💾 Backups & Restore',
    title: 'Automatic Local, Downloads & Google Drive Backups',
    intro: 'Your data stays safe even if you reset your browser, uninstall the extension, or switch PCs. All dates follow DD-MM-YYYY.',
    cards: [
      {
        badge: '🔐 Zero-Knowledge',
        title: 'Encrypted Vaults Inside Every Backup',
        body: 'Public links save normally while Private Vault & Ghost Vault links are encrypted locally with Hybrid RSA-OAEP + AES-256-GCM—even when locked! After restoring on a fresh browser, unlocking with your original PIN/Passcode (or Recovery Key) restores every hidden link back into its vault.'
      },
      {
        badge: '📂 Custom PC Folder',
        title: 'Auto-Save to Your Chosen Folder',
        body: 'In Settings → Backup & History, click 📂 Choose Folder (e.g., D:\\Backups\\SaveLinks). Every edit auto-updates savelinks-autobackup.json. After a browser restart, click the top 🔓 Reconnect & Sync banner once to resume.'
      },
      {
        badge: '💻 Downloads Auto-Save',
        title: 'Background Auto-Save (Even When Library Is Closed)',
        body: 'Automatically writes an encrypted snapshot to Downloads\\SaveLinks-Backups\\savelinks-latest-backup.json 15 seconds after changes—even when you save from Popup or Right-Click without opening Library.'
      },
      {
        badge: '☁️ Google Drive',
        title: 'Cloud Sync to Your Google Drive',
        body: 'Copy the Redirect URI shown in Settings, paste your Google OAuth Client ID, and click Connect Google Drive (uses restricted drive.file scope for SaveLinks_Backups only). Supports auto-backup on changes and 1-click Restore from Drive.'
      },
      {
        badge: '📄 Merge / Replace',
        title: 'Portable JSON & Backup History Log',
        body: 'Export or import .json backups anytime using Merge (combine with current links) or Replace (clean restore). Every automatic and manual backup is logged with DD-MM-YYYY HH:MM timestamps.'
      }
    ]
  },
  {
    id: 'shortcuts',
    tabLabel: '⌨️ Shortcuts & Tips',
    title: 'Keyboard Shortcuts & Power Tips',
    intro: 'Browser-wide shortcuts work on any tab. You can customize or bind extra shortcuts anytime at chrome://extensions/shortcuts (or opera://extensions/shortcuts).',
    shortcuts: [
      { keys: 'Alt + Shift + Right', action: 'Link Player: Next link in active folder queue' },
      { keys: 'Alt + Shift + Left', action: 'Link Player: Previous link in active folder queue' },
      { keys: 'Alt + Shift + M', action: 'Link Player: Switch to next working backup/mirror link' },
      { keys: 'Alt + Shift + S', action: 'Launch interactive on-page Crop & Save overlay' },
      { keys: 'Alt + L  (or Esc × 2)', action: 'Panic Lock: Instantly lock Vault & Ghost Vault in Library' },
      { keys: 'Enter (in Search Bar)', action: 'Unlock 2nd-level Hidden Vault if passcode matches' },
      { keys: 'Ctrl + V (in Edit Modal)', action: 'Paste screenshot image directly as link thumbnail' },
      { keys: 'Unbound (Customizable)', action: 'Quick-Save Page, Silent Save Ghost, Crop & Save Ghost (bind in browser extension shortcuts)' }
    ]
  }
];
