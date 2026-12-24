# Parametric Bases

Add a filter bar to a native [Obsidian Bases](https://obsidian.md/help/bases) table. Pick a category, narrow a date range, or set a minimum priority without editing the saved query. Two tabs can show different selections for the same table.

Selections stay in memory. The plugin saves profiles and table bindings in its own settings when you press **Save**. It leaves Markdown embeds alone.

## Install from source

Use Node.js 22 or later. No dependencies to install.

```sh
git clone https://github.com/bratushkadan/parametric-bases.git
cd parametric-bases
node --test
node build.js
```

1. Create `.obsidian/plugins/parametric-bases/` inside your vault. If you use a custom configuration folder, substitute it for `.obsidian`.
2. Copy `main.js`, `manifest.json`, and `styles.css` into that folder. Keep your existing `data.json` when upgrading.
3. Restart Obsidian and enable **Parametric Bases** under **Community plugins**.

For Android, build on a computer and transfer the same three files to your mobile vault.

## Configure a table

1. Open a standalone `.base` file and select a table view.
2. Run **Parametric Bases: Configure table parameters** from the command palette.
3. Choose a profile. Edit its fields or click **+ Parameter**. Use qualified properties such as `note.status`, `file.name`, or `formula.Rank`.
4. Click **Save**. Use the settings button next to **Reset** to edit the profile later.

The included **Tasks** profile uses `note.task/category`, `note.status`, `note.task/priority`, and `note.completed`. No table is bound by default. Saving under a new profile name creates a separate copy. Editing an existing profile updates every table bound to it. **Disable here** removes the binding for the current view.

## Filters

| Control | Behavior |
| --- | --- |
| Dropdown | Choose one distinct value or All. |
| Multiple values | Match any selected value, including items in list properties. |
| Text search | Match a case-insensitive substring. |
| Minimum | Include the chosen value and higher numbers. Missing values count as zero. |
| Checkbox | Require a truthy value when checked. |
| Hide completed | Exclude rows with the configured completion status or a completion date. |
| Date range | Include both endpoints. Either bound may be empty. |

Different filters combine with AND. Options come from the native query before the extra filters and text search. Table grouping, summaries and limits apply to the filtered result. The native **New** action keeps its normal defaults, so a new item may be hidden by the current filters.

**Reset** restores profile defaults. The Tasks slider defaults to zero. Set it to −1 to include negative priorities down to −1. Closing a tab, reloading the plugin or saving settings resets transient selections.

## Compatibility

Tested with Obsidian 1.16.2 on macOS and an Android 17 emulator. iOS is untested. This plugin uses internal Bases methods, which may change between Obsidian versions. Disable the plugin to restore the native table if an update breaks compatibility.

Bindings use the vault-relative file path and view name. If either changes, update the binding in the plugin settings.
