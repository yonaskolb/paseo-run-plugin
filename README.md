# Run script buttons for Paseo

A [Paseo](https://paseo.sh) plugin that puts a button for each workspace script in the workspace header, so any script runs with one tap.

```
[ ▶ mac ] [ ▶ phone ] [ ▶ verify ]
```

- **One tap to run.** Each script in the workspace's `paseo.json` gets a button with its name. Pressing it starts the script in the background. Paseo supervises the run just as it does one started from its own Scripts menu, but no terminal tab opens.
- **A spinner while it runs.** The ▶ becomes a spinner until the script finishes. Pressing the button while it runs opens the script's output.
- **Failed runs are noted.** If the last run failed, the button's tooltip shows the exit code.

Buttons that don't fit go into the header's overflow menu.

## Install

```bash
paseo plugin install github:yonaskolb/paseo-run-plugin
```

Plugins must be enabled on the daemon (Settings → Plugins). Requires Paseo 0.20.2 or later.

## How it works

The buttons are header buttons registered from the client for every workspace that has scripts. Pressing one calls the plugin's server, which runs `paseo script start <name> --workspace <id>` on the daemon machine. The app only opens a tab for scripts started from its own menu, so these get none.

Paseo sends script status changes to its app in an event that plugins can't read. So after starting a script, the server checks `paseo script ls` every 1.5 seconds until nothing is running, and pushes each change to the buttons.

The server uses the `paseo` CLI on the daemon's `PATH`, falling back to the copy bundled in `/Applications/Paseo.app` on macOS.

## Limits

- **Spinners only follow runs this plugin started.** A script started another way, such as from Paseo's Scripts menu or by an agent, shows as running only when the workspace list is next fetched.
- **No split button.** Paseo's header buttons have no split mode, which is why each script gets its own button instead of one button with a dropdown.

## Development

```bash
npm install
npm run typecheck
paseo plugin install "$PWD"          # install from this folder
paseo plugin reload paseo-run-plugin # after each change
paseo plugin logs paseo-run-plugin
```
