Adds a run button for workspace scripts to the workspace header, so the script you last ran runs again with one tap.

The button shows the default script's name with a play icon. Pressing it starts the script in the background: Paseo supervises it as it does a script started from its own Scripts menu, but no terminal tab opens. While the script runs, the play icon becomes a spinner, and pressing the button shows the script's output. A failed last run is named in the button's tooltip.

The default is whichever script last started in the workspace, however it was started: this button, Paseo's Scripts menu, the CLI, or an agent. To switch scripts, run another one from Paseo's Scripts menu. Starts are noticed while a Paseo client with this plugin is open, and the choice is stored in the workspace's metadata. A workspace that hasn't started a script uses the latest one started in another workspace of the same project, then its first script.

Scripts are started through the `paseo script` CLI on the daemon machine: the one on the daemon's `PATH`, or the copy bundled with Paseo.app on macOS.
