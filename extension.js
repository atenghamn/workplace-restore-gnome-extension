import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const RESTORE_DELAY_MS = 2000;
const SAVE_DEBOUNCE_MS = 3000;
const STATE_FILENAME = 'state.json';

export default class WorkspaceRestoreExtension extends Extension {
    enable() {
        this._windowTracker = Shell.WindowTracker.get_default();
        this._stateFilePath = GLib.build_filenamev([this.path, STATE_FILENAME]);
        this._state = this._loadState();
        this._restoreTimeoutId = null;
        this._restorePending = false;
        this._lastMonitorConfigKey = this._getMonitorConfigKey();

        // Load hardcoded workspace mappings from settings
        this._settings = this.getSettings();
        this._workspaceMappings = this._parseMappings();
        this._settingsChangedId = this._settings.connect(
            'changed::workspace-mappings',
            () => {
                this._workspaceMappings = this._parseMappings();
            },
        );

        // Save when windows move between workspaces or monitors
        this._saveDebounceId = null;
        this._windowEnteredMonitorId = global.display.connect(
            'window-entered-monitor',
            () => this._debounceSave(),
        );
        this._workspaceSignals = [];
        this._workspacesChangedId = global.workspace_manager.connect(
            'notify::n-workspaces',
            () => this._trackWorkspaces(),
        );
        this._trackWorkspaces();

        // Monitor change listener
        this._monitorManager = global.backend.get_monitor_manager();
        this._monitorsChangedId = this._monitorManager.connect(
            'monitors-changed',
            () => this._onMonitorsChanged(),
        );

        console.log('[workspace-restore] Enabled');
    }

    disable() {
        if (this._saveDebounceId) {
            GLib.source_remove(this._saveDebounceId);
            this._saveDebounceId = null;
        }
        if (this._windowEnteredMonitorId) {
            global.display.disconnect(this._windowEnteredMonitorId);
            this._windowEnteredMonitorId = null;
        }
        if (this._workspacesChangedId) {
            global.workspace_manager.disconnect(this._workspacesChangedId);
            this._workspacesChangedId = null;
        }
        this._untrackWorkspaces();
        if (this._restoreTimeoutId) {
            GLib.source_remove(this._restoreTimeoutId);
            this._restoreTimeoutId = null;
        }
        if (this._monitorsChangedId) {
            this._monitorManager.disconnect(this._monitorsChangedId);
            this._monitorsChangedId = null;
        }

        if (this._settingsChangedId) {
            this._settings.disconnect(this._settingsChangedId);
            this._settingsChangedId = null;
        }
        this._settings = null;
        this._workspaceMappings = null;

        if (!this._restorePending)
            this._saveCurrentState();

        this._monitorManager = null;
        this._windowTracker = null;
        this._state = null;
        this._lastMonitorConfigKey = null;

        console.log('[workspace-restore] Disabled');
    }

    _debounceSave() {
        if (this._restorePending)
            return;
        if (this._saveDebounceId)
            GLib.source_remove(this._saveDebounceId);
        this._saveDebounceId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            SAVE_DEBOUNCE_MS,
            () => {
                this._saveCurrentState();
                this._saveDebounceId = null;
                return GLib.SOURCE_REMOVE;
            },
        );
    }

    _trackWorkspaces() {
        this._untrackWorkspaces();
        const wm = global.workspace_manager;
        for (let i = 0; i < wm.get_n_workspaces(); i++) {
            const ws = wm.get_workspace_by_index(i);
            const id = ws.connect('window-added', () => this._debounceSave());
            this._workspaceSignals.push({workspace: ws, id});
        }
    }

    _untrackWorkspaces() {
        for (const {workspace, id} of this._workspaceSignals)
            workspace.disconnect(id);
        this._workspaceSignals = [];
    }

    _getMonitorConfigKey() {
        const n = global.display.get_n_monitors();
        const connectors = [];

        for (let i = 0; i < n; i++) {
            try {
                const connector = global.display.get_monitor_connector(i);
                if (connector)
                    connectors.push(connector);
                else
                    connectors.push(this._geometryLabel(i));
            } catch {
                connectors.push(this._geometryLabel(i));
            }
        }

        connectors.sort();
        return connectors.join('+');
    }

    _geometryLabel(monitorIndex) {
        const geo = global.display.get_monitor_geometry(monitorIndex);
        return `${geo.width}x${geo.height}@${geo.x},${geo.y}`;
    }

    _snapshotWindows() {
        const apps = {};

        for (const w of global.display.list_all_windows()) {
            if (w.get_window_type() !== Meta.WindowType.NORMAL)
                continue;
            if (w.is_skip_taskbar())
                continue;

            const app = this._windowTracker.get_window_app(w);
            if (!app)
                continue;

            const appId = app.get_id();
            if (!apps[appId])
                apps[appId] = [];

            apps[appId].push({
                workspace: w.get_workspace().index(),
                monitor: w.get_monitor(),
            });
        }

        return apps;
    }

    _saveCurrentState() {
        const key = this._getMonitorConfigKey();
        if (!key)
            return;

        // Don't save if the monitor config just changed and we haven't restored yet.
        // Windows are in a transitional state (GNOME crammed them onto remaining monitors).
        if (this._restorePending)
            return;

        const snapshot = this._snapshotWindows();
        if (Object.keys(snapshot).length === 0)
            return;

        this._state[key] = snapshot;
        this._lastMonitorConfigKey = key;

        try {
            const file = Gio.File.new_for_path(this._stateFilePath);
            const contents = new TextEncoder().encode(JSON.stringify(this._state, null, 2));
            file.replace_contents(contents, null, false, Gio.FileCreateFlags.NONE, null);
        } catch (e) {
            console.error('[workspace-restore] Failed to save state:', e.message);
        }
    }

    _loadState() {
        try {
            const file = Gio.File.new_for_path(this._stateFilePath);
            if (!file.query_exists(null))
                return {};

            const [success, contents] = file.load_contents(null);
            if (success)
                return JSON.parse(new TextDecoder().decode(contents));
        } catch (e) {
            console.error('[workspace-restore] Failed to load state:', e.message);
        }
        return {};
    }

    _onMonitorsChanged() {
        if (this._restoreTimeoutId) {
            GLib.source_remove(this._restoreTimeoutId);
        }

        this._restorePending = true;

        this._restoreTimeoutId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            RESTORE_DELAY_MS,
            () => {
                this._restoreState();
                this._restoreTimeoutId = null;
                this._restorePending = false;
                this._lastMonitorConfigKey = this._getMonitorConfigKey();
                return GLib.SOURCE_REMOVE;
            },
        );
    }

    _parseMappings() {
        const raw = this._settings.get_strv('workspace-mappings');
        const mappings = new Map();
        for (const entry of raw) {
            const lastColon = entry.lastIndexOf(':');
            if (lastColon === -1)
                continue;

            const tail = entry.substring(lastColon + 1);
            const tailNum = parseInt(tail);
            let appId, workspace, connector;

            if (!isNaN(tailNum) && String(tailNum) === tail) {
                appId = entry.substring(0, lastColon);
                workspace = tailNum;
                connector = null;
            } else {
                const prevColon = entry.lastIndexOf(':', lastColon - 1);
                if (prevColon === -1)
                    continue;
                appId = entry.substring(0, prevColon);
                workspace = parseInt(entry.substring(prevColon + 1, lastColon));
                if (isNaN(workspace))
                    continue;
                connector = tail;
            }

            if (!mappings.has(appId))
                mappings.set(appId, []);
            mappings.get(appId).push({workspace, connector});
        }
        return mappings;
    }

    _findMonitorByConnector(connector) {
        const n = global.display.get_n_monitors();
        for (let i = 0; i < n; i++) {
            try {
                if (global.display.get_monitor_connector(i) === connector)
                    return i;
            } catch {}
        }
        return -1;
    }

    _restoreState() {
        // Prefer hardcoded mappings over snapshot-based restore
        if (this._workspaceMappings && this._workspaceMappings.size > 0) {
            this._restoreFromMappings();
            return;
        }

        this._restoreFromSnapshot();
    }

    _restoreFromMappings() {
        const workspaceManager = global.workspace_manager;
        const appSystem = Shell.AppSystem.get_default();
        let moved = 0;

        for (const [appId, rules] of this._workspaceMappings) {
            const app = appSystem.lookup_app(appId);
            if (!app)
                continue;

            // Prefer a rule whose connector is currently connected; fall back to "Any"
            let rule = rules.find(r =>
                r.connector && this._findMonitorByConnector(r.connector) >= 0);
            if (!rule)
                rule = rules.find(r => !r.connector);
            if (!rule)
                continue;

            const windows = app.get_windows().filter(
                w => w.get_window_type() === Meta.WindowType.NORMAL,
            );

            for (const w of windows) {
                if (rule.connector) {
                    const monitorIdx = this._findMonitorByConnector(rule.connector);
                    if (monitorIdx >= 0 && w.get_monitor() !== monitorIdx) {
                        w.move_to_monitor(monitorIdx);
                        moved++;
                    }
                }

                while (workspaceManager.get_n_workspaces() <= rule.workspace)
                    workspaceManager.append_new_workspace(false, global.get_current_time());

                const targetWs = workspaceManager.get_workspace_by_index(rule.workspace);
                if (targetWs && w.get_workspace() !== targetWs) {
                    w.change_workspace(targetWs);
                    moved++;
                }
            }
        }

        console.log(`[workspace-restore] Applied mappings: ${moved} window moves`);
    }

    _restoreFromSnapshot() {
        const key = this._getMonitorConfigKey();
        const saved = this._state[key];

        if (!saved) {
            console.log(`[workspace-restore] No saved state for config: ${key}`);
            return;
        }

        const nMonitors = global.display.get_n_monitors();
        const workspaceManager = global.workspace_manager;
        const appSystem = Shell.AppSystem.get_default();
        let moved = 0;

        for (const [appId, windowStates] of Object.entries(saved)) {
            const app = appSystem.lookup_app(appId);
            if (!app)
                continue;

            const windows = app.get_windows().filter(
                w => w.get_window_type() === Meta.WindowType.NORMAL,
            );

            for (let i = 0; i < Math.min(windows.length, windowStates.length); i++) {
                const w = windows[i];
                const target = windowStates[i];

                // Ensure workspace exists
                while (workspaceManager.get_n_workspaces() <= target.workspace)
                    workspaceManager.append_new_workspace(false, global.get_current_time());

                const targetWs = workspaceManager.get_workspace_by_index(target.workspace);
                if (targetWs && w.get_workspace() !== targetWs) {
                    w.change_workspace(targetWs);
                    moved++;
                }

                if (target.monitor < nMonitors && w.get_monitor() !== target.monitor) {
                    w.move_to_monitor(target.monitor);
                    moved++;
                }
            }
        }

        console.log(`[workspace-restore] Restored config "${key}": ${moved} window moves`);
    }
}
