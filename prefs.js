import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class WorkspaceRestorePreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        this._settings = this.getSettings();

        const page = new Adw.PreferencesPage({
            title: 'Workspace Assignments',
            icon_name: 'view-grid-symbolic',
        });
        window.add(page);

        // Current rules
        this._rulesGroup = new Adw.PreferencesGroup({
            title: 'Window Rules',
            description: 'Assign each application to a workspace number',
        });
        page.add(this._rulesGroup);

        for (const {appId, workspace} of this._loadMappings())
            this._addMappingRow(appId, workspace);

        // Add rule section
        const addGroup = new Adw.PreferencesGroup({title: 'Add Rule'});
        page.add(addGroup);

        const installedApps = Gio.AppInfo.get_all()
            .filter(a => a instanceof Gio.DesktopAppInfo && a.should_show())
            .sort((a, b) => a.get_display_name().localeCompare(b.get_display_name()));
        this._installedApps = installedApps;

        const model = new Gtk.StringList();
        for (const app of installedApps)
            model.append(app.get_display_name());

        const comboRow = new Adw.ComboRow({
            title: 'Application',
            subtitle: 'Pick an app then press +',
            model,
            enable_search: true,
        });

        const addBtn = new Gtk.Button({
            icon_name: 'list-add-symbolic',
            valign: Gtk.Align.CENTER,
            tooltip_text: 'Add rule for this application',
            css_classes: ['flat'],
        });
        addBtn.connect('clicked', () => {
            const idx = comboRow.get_selected();
            if (idx === Gtk.INVALID_LIST_POSITION || idx >= installedApps.length)
                return;

            const appId = installedApps[idx].get_id();
            const existing = this._loadMappings();
            if (existing.some(m => m.appId === appId))
                return;

            existing.push({appId, workspace: 0});
            this._saveMappings(existing);
            this._addMappingRow(appId, 0);
        });
        comboRow.add_suffix(addBtn);
        addGroup.add(comboRow);
    }

    _loadMappings() {
        const raw = this._settings.get_strv('workspace-mappings');
        const mappings = [];
        for (const entry of raw) {
            const sep = entry.lastIndexOf(':');
            if (sep === -1)
                continue;
            const appId = entry.substring(0, sep);
            const workspace = parseInt(entry.substring(sep + 1));
            if (!isNaN(workspace))
                mappings.push({appId, workspace});
        }
        return mappings;
    }

    _saveMappings(mappings) {
        this._settings.set_strv(
            'workspace-mappings',
            mappings.map(m => `${m.appId}:${m.workspace}`),
        );
    }

    _addMappingRow(appId, workspace) {
        const appInfo = Gio.DesktopAppInfo.new(appId);
        const name = appInfo ? appInfo.get_display_name() : appId;

        const row = new Adw.ActionRow({
            title: name,
            subtitle: appId,
        });

        const icon = appInfo?.get_icon();
        if (icon)
            row.add_prefix(new Gtk.Image({gicon: icon, pixel_size: 32}));

        const spin = new Gtk.SpinButton({
            adjustment: new Gtk.Adjustment({
                lower: 1,
                upper: 20,
                step_increment: 1,
                value: workspace + 1,
            }),
            valign: Gtk.Align.CENTER,
        });
        spin.connect('value-changed', () => {
            const mappings = this._loadMappings();
            const entry = mappings.find(m => m.appId === appId);
            if (entry) {
                entry.workspace = spin.get_value_as_int() - 1;
                this._saveMappings(mappings);
            }
        });
        row.add_suffix(spin);

        const removeBtn = new Gtk.Button({
            icon_name: 'edit-delete-symbolic',
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
            tooltip_text: 'Remove rule',
        });
        removeBtn.connect('clicked', () => {
            this._rulesGroup.remove(row);
            const mappings = this._loadMappings().filter(m => m.appId !== appId);
            this._saveMappings(mappings);
        });
        row.add_suffix(removeBtn);

        this._rulesGroup.add(row);
    }
}
