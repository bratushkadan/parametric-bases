# Parametric Bases

Add a filter bar to a native [Obsidian Bases](https://obsidian.md/help/bases) table. Pick a category, narrow a date range, or set a minimum priority without editing the saved query. Two tabs can show different selections for the same table.

The selected profile name lives in the view’s YAML. Reusable profile definitions live in the plugin settings. Temporary filter values stay in memory per tab. Markdown embeds keep their native behavior.

## Install from source

Built and tested with Node.js 26.15.1. No dependencies to install.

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

## Create a Tasks view

Open a standalone base, run **Parametric Bases → Create Tasks view** from the command palette and enter a namespace such as `health` or `work/team`. The same action is available in **Configure table parameters**. The plugin adds a native Table view to the current file. Running the command again for that namespace opens the existing view. Other views keep their formulas and settings.

- A namespace of `health` selects notes tagged `task` and `health`. The editable category column, grouping and dropdown use `health/category`. The shared Tasks profile stays unchanged.
- The template includes name, priority, status, duration, due date, completion date and category. It sorts by numeric priority, then name. Formula Forge helpers are used when present at creation time. Without them the template uses native formulas. Other devices need the same helpers if a view references them.
- Native **New** uses the view's tags and includes `completed`, `duration`, `task/priority` (0) and the category key. Existing tasks need a `completed` property, which can be blank. Global filters and any base-wide new-item template still apply.
- Choose **All namespaces** to group tasks across areas by a calculated, read-only category. For vault-wide results, start with a base without global filters. A scope-specific table is the place to edit category values.

A simple native Bases formula for the first nonempty value of any property ending in `/category` is

```js
file.properties.keys().filter(value.endsWith("/category")).sort().map(file.properties[value]).filter(!value.isEmpty())[0]
```

The generated overview prefers an exact tag match in tag order, then a matching parent tag, then the legacy `task/category` key, then the first remaining nonempty match in sorted key order. No match leaves the row uncategorized.

The template creates regular YAML once. You can edit it afterwards. Existing declarations with the same formula name but different expressions are preserved by allocating another name. If a complex YAML layout cannot be safely extended, the command refuses the write. As with other Bases edits, Obsidian may reformat YAML on save.

For custom profiles, `note.{{namespace}}/extra` resolves to the corresponding note property in a scoped view. The default `note.task/category` field automatically uses the scoped category when a view declares a namespace. Creating a view does not rename existing note properties.

## Choose a profile

Open a standalone `.base` file. In **Add view** or **Configure view**, choose **Table** and set **Parameter profile** to **Tasks**. Choose **None** to remove the panel for that view. You can also run **Parametric Bases: Configure table parameters** or use the settings button next to Reset, then click **Apply**.

In a template, add one property to the view:

```yaml
views:
  - type: table
    name: Backlog
    parameterProfile: Tasks
    order:
      - file.name
      - task/category
      - task/priority
      - status
```

Moving, copying or renaming the file or view preserves the selection. Profile names are case-sensitive. If you share a base with a different vault, make sure that vault has a matching profile. Missing profiles leave the table unfiltered.

## Manage profiles

Use **Settings → Parametric Bases → Manage profiles** to create or edit a shared profile. Editing an existing profile changes every table using it. Enter another name to save a separate copy. Selecting a profile for a view never edits its field definitions.

The included Tasks profile uses `note.task/category`, `note.status`, `note.task/priority` and `note.completed`. Click **+ Parameter** to add controls. Use qualified properties such as `file.name`, `file.tags` or `formula.Rank`. Save, then select the new profile in the table.

## Upgrading from 0.2.0

Keep your existing `data.json`. On startup the plugin adds `parameterProfile` to each previously bound table and checks the saved file before retiring the legacy link. Existing declarations take priority. It preserves unrelated YAML and comments. A missing file, ambiguous view or unsupported YAML layout leaves the link pending for a later startup. Use the command to resolve pending selections if the native selector is unavailable.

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
