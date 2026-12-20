# Snap build (local test)

The snap is published on the Snap Store as `veggix-home` (`sudo snap install veggix-home`). This page describes how to build it locally for testing.
The snap name `veggix-home` is registered to the project owner on the Snap Store.

## Tools (Debian 13)

```
sudo apt install snapd
sudo snap install snapcraft --classic
sudo snap install lxd
sudo lxd init --minimal
sudo usermod -aG lxd $USER      # then log out and log in again
```

## Build and install

```
./scripts/build-snap.sh
sudo snap install --dangerous ./veggix-home_0.9.3_amd64.snap
veggix-home
```

The script builds the unpacked app (`npm run dist:dir`) and packs it with `snapcraft`.
`ffmpeg`, `melt` (MLT) and `frei0r-plugins` come from the Ubuntu archive of the `core24` base
and are staged inside the snap, so the snap does not use the programs of the host.

## What to check

Run inside the snap environment:

```
snap run --shell veggix-home -c 'ffmpeg -version | head -1; ffprobe -version | head -1; melt -version 2>&1 | head -2'
snap run --shell veggix-home -c 'melt -query filters 2>&1 | grep -c -i -E "qtext|brightness|affine"'
snap run --shell veggix-home -c 'melt -query filter=qtext 2>&1 | grep -i opacity'
```

Then in the app:

1. Import a video from your home folder and from a USB disk (for the disk, run `sudo snap connect veggix-home:removable-media` first).
2. Play the preview and move through the timeline.
3. Add a title (text) and check that it is rendered in the preview and in the export.
4. Export with the MLT renderer and with the FFmpeg renderer (MP4), and export a GIF.
5. Save a project, close the app, open the project again.

## Known differences from the .deb

- In a snap `HOME` points to `~/snap/veggix-home/<revision>`, so settings, autosave, log and cache are stored
  there (`~/snap/veggix-home/current/.config/veggix-vegas`) and not in `~/.config/veggix-vegas`.
  Your real home folder is available through the `home` plug.
- Hidden folders in your home folder and external disks are not visible unless the `home` and
  `removable-media` plugs are connected (`snap connections veggix-home`).
- The Chromium sandbox of Electron is switched off (`--no-sandbox`); the snap confinement is used instead.

## If something fails

Send the output of the failing command, plus:

```
snap logs veggix-home -n 50
snap connections veggix-home
journalctl -n 50 | grep -i apparmor     # blocked file access shows as DENIED
```
