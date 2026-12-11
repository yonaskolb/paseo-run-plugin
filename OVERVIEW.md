Adds a button for each workspace script to the workspace header, so any script runs with one tap.

Each button shows a script's name from the workspace's `paseo.json` with a play icon. Pressing it starts the script in the background: Paseo supervises it as it does a script started from its own Scripts menu, but no terminal tab opens. While the script runs, the play icon becomes a spinner, and pressing the button shows the script's output. A failed last run is named in the button's tooltip. Buttons that don't fit go in the header's overflow menu.

Paseo doesn't tell plugins when scripts start and stop. After this plugin starts a script, its server checks the workspace's scripts every 1.5 seconds until none is running. A script started another way, such as from Paseo's Scripts menu, shows its running state only when the workspace list is next fetched.

Scripts are started and listed through the `paseo script` CLI on the daemon machine: the one on the daemon's `PATH`, or the copy bundled with Paseo.app on macOS.
