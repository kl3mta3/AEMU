# AEMU: Action Execution and Monitoring Utility

AEMU is a desktop app for running GitHub Actions without opening GitHub. Pick a repository, pick a machine (an iPhone simulator, an Android emulator, Windows, macOS or Linux), press Start, and download the results when the run finishes.

The machines are GitHub's own hosted runners. AEMU starts them, watches them, and brings back what they produce.

> AEMU is an early build. Windows is the only platform with a ready-made download so far.

## What you can do with it

- Start a session on iOS, iPadOS, Android, Windows, macOS, Linux, tvOS, watchOS or visionOS
- Run your own script on that machine and get screenshots or logs back
- Run any action that already exists in a repository
- Add a new action by dropping a file, filling in a short form, or typing the code
- Create a new repository
- Upload a folder from your PC to a repository before running anything
- Download builds and other files a run produced

## Install

1. Download `AEMU_0.1.0_x64-setup.exe` from the Releases page and run it.
2. Or download `AEMU.exe` and run it directly. It needs no installation.

Windows may show a "Windows protected your PC" warning because the app is not signed yet. Choose **More info**, then **Run anyway**.

## Sign in

You sign in with GitHub every time you open AEMU.

1. Click **Sign in with GitHub**.
2. AEMU shows a short code and copies it for you. Your browser opens GitHub's sign-in page.
3. Paste the code on that page and approve.
4. Go back to AEMU. It continues by itself.

After signing in, AEMU can use every repository and organization your GitHub account can.

**If an organization is missing:** some organizations block apps until an owner approves them. Ask an owner of that organization to approve AEMU, then click **Reload list**.

**If you want AEMU limited to a few repositories:** open **Advanced: limit AEMU to selected repositories** on the sign-in screen and follow the three steps there. This creates a GitHub App of your own that only reaches the repositories you choose.

## Start a session

1. **Organization:** choose an organization, or **None (my account)** for your own repositories.
2. **Repository:** choose the repository to work in.
3. **Platform** and **Version:** choose what to run on, for example Android and an API level, or iOS and an iOS version.
4. **Device:** choose the device, where the platform has them (iPhone 17 Pro, Pixel 9, and so on).
5. **Action:** leave it on **AEMU session**.
6. **Branch:** choose the branch to run on.
7. **Mode:**
   - **Capture the screen** takes screenshots for the number of minutes you set.
   - **Headless** runs your script and keeps only the logs.
8. Optional: drop a `.sh` or `.ps1` script onto **Drop files here**. It runs on the machine once it has started.
9. Click **Start**.

The first time you start a session in a repository, AEMU adds one file to it: `.github/workflows/aemu-session.yml`. That file tells GitHub how to run the session. AEMU asks before adding it.

## Run an action that is already in the repository

Open the **Action** dropdown. The repository's actions are listed there. Choose one, fill in any fields it asks for, and click **Start**.

An action can only be started this way if its file has a `workflow_dispatch` trigger and is on the repository's default branch. AEMU tells you when a chosen action is missing that trigger.

## Add a new action

There are three ways:

- **Drop a file:** drop a `.yml` file onto **Drop files here**. AEMU adds it to the repository.
- **Use the form:** choose **New action from a template** in the Action dropdown. Give it a name, choose a machine, and type the commands to run. Tick **Save a folder as a build** if the commands produce files you want to download.
- **Type the code:** choose **New action from code** and write the action yourself.

## Create a repository

1. Choose where it should live in the **Organization** dropdown.
2. Click **New repository**.
3. Type a name. Leave **Private** ticked unless you want it public.
4. Click **Create repository**.

The new repository starts with a README so actions can run in it straight away.

## Upload code to a repository

Use this to send changes from your PC before you run an action on them.

1. Choose the repository and branch.
2. Open **Upload code to this repository** at the bottom of the Session panel.
3. Click **Choose folder** and pick the folder on your PC.
4. Change the commit message if you want.
5. Click **Upload**.

Good to know:

- Only new and changed files are sent, as a single commit.
- Files listed in `.gitignore` are left out.
- Files on GitHub that are not in your folder stay where they are, unless you tick **Also delete files on GitHub that are not in the folder**.
- One upload can carry about 450 new or changed files, and each file can be up to 40 MB. For anything bigger, use git or GitHub Desktop.

## Runs and builds

The **Runs and builds** panel lists recent runs for the selected repository and shows whether each one is waiting, running, finished or failed.

- Click **Download** next to a build to save it.
- Click **Downloads folder** to open where they are saved: the `AEMU` folder inside your Downloads folder.
- Click **Refresh** to update the list.

GitHub deletes builds after a while. Those show as **Expired**.

## What it costs

AEMU is free. The machines are GitHub's, and GitHub's normal Actions pricing applies:

- **Public repositories:** free.
- **Private repositories:** each run uses minutes from your GitHub plan. Linux counts at the normal rate, Windows counts double, and macOS counts ten times. iOS, iPadOS, tvOS, watchOS and visionOS sessions all run on macOS machines.

Keep capture times short on private repositories.

## Privacy

- AEMU talks only to GitHub.
- Your sign-in is kept on your own PC, in Windows Credential Manager.
- There is no AEMU server and nothing is collected.

## Not available yet

- Live video of the screen with touch and keyboard control
- A live console on the running machine
- Phone and tablet versions of AEMU
- Ready-made downloads for macOS and Linux

## Build it yourself

You need [Node.js](https://nodejs.org) and [Rust](https://rustup.rs).

```
npm install
npx tauri build
```

The app and installers appear in `src-tauri/target/release`.
