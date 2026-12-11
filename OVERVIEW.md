Adds a run button for workspace scripts to the workspace header, so a script runs with one tap.

The button shows the default script's name with a play icon. Pressing it starts the script in the background: Paseo supervises it as it does a script started from its own Scripts menu, but no terminal tab opens. While the script runs, the play icon becomes a spinner, and pressing the button shows the script's output. A failed last run is named in the button's tooltip.

The chevron beside it lists every script in the workspace's `paseo.json`. Choosing one runs it and makes it the default. The menu also shows the default script's output and stops running scripts.

The default is stored in the workspace's metadata. A workspace that hasn't chosen one uses the latest choice made in another workspace of the same project, then its first script.

Scripts are started and stopped through the `paseo script` CLI on the daemon machine: the one on the daemon's `PATH`, or the copy bundled with Paseo.app on macOS.
