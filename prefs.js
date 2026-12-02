import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class WorkspaceRestorePreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        this._settings = this.getSettings();

        // Discover connected monitors
        this._monitors = [];
        const gdkDisplay = Gdk.Display.get_default();
        if (gdkDisplay) {
            const monitorList = gdkDisplay.get_monitors();
            for (let i = 0; i < monitorList.get_n_items(); i++) {
                const mon = monitorList.get_item(i);
                this._monitors.push({
                    connector: mon.get_connector(),
                    description: mon.get_description() || mon.get_model() || mon.get_connector(),
                });
            }
        }

        const page = new Adw.PreferencesPage({
            title: 'Workspace Assignments',
            icon_name: 'view-grid-symbolic',
        });
        window.add(page);

        // Current rules
        this._rulesGroup = new Adw.PreferencesGroup({
            title: 'Window Rules',
            description: 'Assign each application to a workspace and monitor. Add an app twice for different monitor configs (specific monitor rules override "Any").',
        });
        page.add(this._rulesGroup);

        this._ruleStates = [];
        for (const {appId, workspace, connector} of this._loadMappings())
            this._addMappingRow(appId, workspace, connector);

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
            this._addMappingRow(appId, 0, null);
            this._saveAllMappings();
        });
        comboRow.add_suffix(addBtn);
        addGroup.add(comboRow);
    }

    _loadMappings() {
        const raw = this._settings.get_strv('workspace-mappings');
        const mappings = [];
        for (const entry of raw) {
            const lastColon = entry.lastIndexOf(':');
            if (lastColon === -1)
                continue;

            const tail = entry.substring(lastColon + 1);
            const tailNum = parseInt(tail);

            if (!isNaN(tailNum) && String(tailNum) === tail) {
                mappings.push({
                    appId: entry.substring(0, lastColon),
                    workspace: tailNum,
                    connector: null,
                });
            } else {
                const prevColon = entry.lastIndexOf(':', lastColon - 1);
                if (prevColon === -1)
                    continue;
                const ws = parseInt(entry.substring(prevColon + 1, lastColon));
                if (isNaN(ws))
                    continue;
                mappings.push({
                    appId: entry.substring(0, prevColon),
                    workspace: ws,
                    connector: tail,
                });
            }
        }
        return mappings;
    }

    _saveAllMappings() {
        this._settings.set_strv(
            'workspace-mappings',
            this._ruleStates.map(s => s.connector
                ? `${s.appId}:${s.workspace}:${s.connector}`
                : `${s.appId}:${s.workspace}`),
        );
    }

    _addMappingRow(appId, workspace, connector) {
        const state = {appId, workspace, connector};
        this._ruleStates.push(state);

        const appInfo = Gio.DesktopAppInfo.new(appId);
        const name = appInfo ? appInfo.get_display_name() : appId;

        const row = new Adw.ActionRow({
            title: name,
            subtitle: appId,
        });

        const icon = appInfo?.get_icon();
        if (icon)
            row.add_prefix(new Gtk.Image({gicon: icon, pixel_size: 32}));

        // Monitor dropdown
        const monModel = new Gtk.StringList();
        monModel.append('Any');
        let activeMonIdx = 0;
        for (let i = 0; i < this._monitors.length; i++) {
            const mon = this._monitors[i];
            monModel.append(`${mon.connector} (${mon.description})`);
            if (mon.connector === connector)
                activeMonIdx = i + 1;
        }
        const monDrop = new Gtk.DropDown({
            model: monModel,
            selected: activeMonIdx,
            valign: Gtk.Align.CENTER,
            tooltip_text: 'Target monitor',
        });
        monDrop.connect('notify::selected', () => {
            const sel = monDrop.get_selected();
            state.connector = sel === 0 ? null : this._monitors[sel - 1].connector;
            this._saveAllMappings();
        });
        row.add_suffix(monDrop);

        // Workspace spinner
        const spin = new Gtk.SpinButton({
            adjustment: new Gtk.Adjustment({
                lower: 1,
                upper: 20,
                step_increment: 1,
                value: workspace + 1,
            }),
            valign: Gtk.Align.CENTER,
            tooltip_text: 'Target workspace',
        });
        spin.connect('value-changed', () => {
            state.workspace = spin.get_value_as_int() - 1;
            this._saveAllMappings();
        });
        row.add_suffix(spin);

        const removeBtn = new Gtk.Button({
            icon_name: 'edit-delete-symbolic',
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
            tooltip_text: 'Remove rule',
        });
        removeBtn.connect('clicked', () => {
            const idx = this._ruleStates.indexOf(state);
            if (idx >= 0)
                this._ruleStates.splice(idx, 1);
            this._rulesGroup.remove(row);
            this._saveAllMappings();
        });
        row.add_suffix(removeBtn);

        this._rulesGroup.add(row);
    }
}
