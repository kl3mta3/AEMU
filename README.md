# AEMU: Action Execution and Monitoring Utility

AEMU is a desktop app for running GitHub Actions without opening GitHub. Pick a repository, pick a machine (an iPhone simulator, an Android emulator, Windows, macOS or Linux), press Start, and download the results when the run finishes.

The machines are GitHub's own hosted runners. AEMU starts them, watches them, and brings back what they produce.

The full guide is the [AEMU wiki](https://github.com/kl3mta3/AEMU/wiki), also at [aemu.app/wiki](https://aemu.app/wiki). There are short [video tutorials](https://aemu.app/videos) too.

## What you can do with it

- Start a session on iOS, iPadOS, Android, Windows, macOS, Linux, tvOS, watchOS or visionOS
- Run your own script on that machine and get screenshots or logs back
- Run any action that already exists in a repository
- Add a new action by dropping a file, filling in a short form, or typing the code
- Create a new repository
- Work on a repository from your PC: see changes, commit, push, pull, branch and merge
- Download builds and other files a run produced

## Install

Get AEMU for Windows, Mac or Linux from [aemu.app](https://aemu.app/#download) or the Releases page.

1. On Windows, download the file ending in `-setup.exe` and run it.
2. Or download the plain `.exe` and run it directly. It needs no installation.

Windows may show a "Windows protected your PC" warning because the app is not signed yet. Choose **More info**, then **Run anyway**.

## Sign in

You sign in with GitHub once. AEMU keeps you signed in on this PC, in the Windows Credential Manager, until you click **Sign out**. It also reopens the organization, repository and branch you used last.

1. Click **Sign in with GitHub**. Your browser opens GitHub.
2. Approve AEMU there.
3. Go back to AEMU. It continues by itself.

If the browser page does not work, click **Sign in with a code instead**. AEMU shows a short code to paste on GitHub.

## Minutes left

Above the dropdowns, AEMU shows how many GitHub Actions minutes the selected account or organization has left this month. It is green while there is plenty, yellow at 120 or fewer, orange at 60 or fewer, and red at zero or below. Below zero it also shows what GitHub has charged. Hold the mouse over it for the plan and the amount used.

The number is in base (Linux) minutes. Other machines use them up faster: **Cost: 10.3x** at the top right of the Session panel means one minute on that platform uses 10.3 base minutes. AEMU reads GitHub's current prices about once a day, so the multiplier follows any price change. Public repositories are free and are not counted. For an organization, GitHub only shares this with owners and billing managers.

## The tray icon

Closing AEMU with the X, or minimizing it, sends it to the icons next to the clock, where it keeps running: Scheduled Tasks, notifications and phone connections carry on. Opening AEMU again brings back the copy that is running. Hold the mouse over the icon to see how many runs are running and done for the selected repository. Click the icon to open AEMU again. Right-click it for **Open AEMU** and **Close AEMU**. **Close AEMU** is what stops it completely.

## What AEMU can reach

After signing in, AEMU can use every repository and organization your GitHub account can.

**If an organization is missing:** some organizations block apps until an owner approves them. Ask an owner of that organization to approve AEMU, then click **Reload list**.

**If you want AEMU limited to a few repositories:** open **Advanced: limit AEMU to selected repositories** on the sign-in screen and follow the three steps there. This creates a GitHub App of your own that only reaches the repositories you choose.

## Finding your way around

Two buttons sit under the AEMU title: **Sessions** and **Repo**. Below them are three dropdowns that stay the same on both:

- **Organization:** an organization, or **Personal Account (No Organization)** for your own repositories. Right-click an organization in the list to star it, which keeps it at the top, or to hide it; **View hidden** at the bottom of the list shows the hidden ones so you can pick one or right-click it to bring it back.
- **Repository:** the repository to work in. Right-click a repository to hide it from the list, and use **View hidden** at the bottom the same way. Hiding only tidies the list on this PC; nothing changes on GitHub. Right-click also offers **Star**: starred repositories stay at the top of the list, whichever organization is chosen, with their organization's name beside them. Picking one switches the Organization to match. Two entries at the top show many repositories together, newest runs first, each marked with its repository: **(Show all - this account)** for the chosen organization, and **(Show all - all orgs)** for your personal account and every organization. Hidden repositories and organizations are left out. In that view the **Action** list holds every repository's actions, grouped by repository: choose one and AEMU sets up Start for that repository while the list of runs stays combined. The combined list holds the newest 100 runs, up to 10 from each repository, and re-reads every two minutes, or every few seconds for repositories that have a run in progress. With more than about 25 repositories, quiet ones are re-read less often, to stay inside GitHub's hourly limit; **Refresh** reads them all at once.
- **Branch:** the branch to run on or work on.

**Sessions** is where you start machines and actions and download what they produce. **Repo** is where you work on the repository's files from your PC.

## Start a session

1. Choose the **Organization**, **Repository** and **Branch** at the top.
2. **Action:** leave it on **AEMU session**.
3. **Platform** and **Version:** choose what to run on, for example Android and an API level, or iOS and an iOS version.
4. **Device:** choose the device, where the platform has them (iPhone 17 Pro, Pixel 9, and so on).
5. **Mode:**
   - **Capture the screen** takes screenshots for the number of minutes you set.
   - **Headless** runs your script and keeps only the logs.
6. Optional: drop a `.sh` or `.ps1` script onto **Drop files here**. It runs on the machine once it has started.
7. Click **Start**.

The first time you start a session in a repository, AEMU adds one file to it: `.github/workflows/aemu-session.yml`. That file tells GitHub how to run the session. AEMU asks before adding it.

Runs use what is on GitHub. If your PC has commits or changes that are not pushed yet, AEMU says so above the platform choice.

## Run an action that is already in the repository

Open the **Action** dropdown. The repository's actions are listed there. Choose one, fill in any fields it asks for, and click **Start**.

An action can only be started this way if its file has a `workflow_dispatch` trigger and is on the repository's default branch. AEMU tells you when a chosen action is missing that trigger.

### Use AEMU's options with your own action

Video of the screen, screenshots and headless recording need AEMU's steps inside the action. Your own actions do not have them at first, so the three options start unticked for such an action.

Tick any of them and AEMU offers to add its steps. Leave them unticked and the action runs as it is.

1. Click **Show what would be added**. A window shows your action with every new line marked `+`. Nothing else in the file changes, and AEMU refuses to go on if it cannot be sure of that.
2. Tick the jobs that should get the steps, and choose what each one shows: the machine's screen, an Android emulator or an iOS simulator.
3. Click **Commit**. The change is held in AEMU and nothing has been sent to GitHub. **Undo** throws it away.
4. Click **Push**. AEMU sends the change to the chosen branch as one commit.

If GitHub refuses the push, usually because the branch is protected, **Push to a new branch** puts the change on a branch of its own for you to merge.

What is added: one option named `aemu`, and four steps in each ticked job. Two at the start begin the screen capture, and two at the end save it as a build. The steps only run when AEMU starts the action with an option switched on. Started from GitHub, on a push, or from AEMU with the options off, they are skipped. A problem in AEMU's steps never fails your job.

The capture lasts as long as the job does, so **Keep open** is not shown for these actions.

## Add a new action

There are three ways:

- **Drop a file:** drop a `.yml` file onto **Drop files here**. AEMU adds it to the repository.
- **Use the form:** choose **New action from a template** in the Action dropdown. Give it a name, choose a machine, and type the commands to run. Tick **Save a folder as a build** if the commands produce files you want to download.
- **Type the code:** choose **New action from code** and write the action yourself.

## Create an action

**Create action**, at the top of the window to the left of the Sessions tab, opens the action builder in its own window. You build an action from steps, the same way a Scheduled Task is built from events, and AEMU writes the action file and adds it to the repository. **Edit action**, beside it, opens the action chosen in the list in the same builder.

**Starting out**

- **Organization, Repository and Branch** at the top start on what you had chosen in the main window. Change them to make the action for another repository.
- AEMU looks at the repository and fills in what it can: the kind of project, the language version if the repository names one, the package manager, and a first set of steps (get the code, set up the language, install, build and test). Change or remove any of it.

**When it runs**

By hand (with options you define: text, a tick box or a choice), on push (to branches you name, and only when chosen folders change), when a tag is pushed, on pull request, on a timer, when a release is published, when another action finishes, or when another action calls it.

**Steps**

Click **+** to open the list of steps, grouped and searchable:

- **Code and setup:** Get the code; Set up a language (Node.js, Python, Java, .NET, Go, Rust, Flutter, Ruby, PHP); Keep folders between runs; Set up Android; Choose the Xcode version; Set up Docker.
- **Build and test:** Run commands (typed, or a script file in the repository); Build an Android app; Build an iPhone or Mac app; Build a Tauri app; Build an Electron app; Build a Unity project; Build a Docker image; Show test results on the run; Send coverage to Codecov.
- **Builds and releases:** Save a build; Fetch a build from an earlier job; Make a release; Add files to a release; Create a tag.
- **Publish and deploy:** Sign in to a container registry; npm; PyPI; NuGet; crates.io; GitHub Pages; TestFlight; Google Play; Copy files to a server; Run commands on a server; FTP; Amazon S3; Azure App Service; Google Cloud Storage; Cloudflare Pages; Vercel; Netlify.
- **Signing:** Sign a Windows program; Sign a Mac app (and have Apple check it); Sign an Android app.
- **Tell people:** Call a webhook (plain, Slack, Discord, Teams, or a deploy webhook such as Coolify's); Send an email; Comment on the pull request; Write on the run's summary; Start a Scheduled Task in AEMU.
- **Security and checks:** Scan the code with CodeQL; Check new dependencies; Look for leaked secrets.
- **Flow:** Start another action.
- **AEMU's own:** Run commands on an Android emulator; Start an iPhone simulator. To add AEMU's live view to an action, commit it and then tick an option under **AEMU options** on Sessions.
- **Anything else:** Use an action from GitHub by name; Custom step, written as plain YAML.

**Save a build** and the release steps know what the steps above them build and where. **Which build** lists those builds by name: Save a build starts on the nearest one above it, and the release steps start on all of them. Pick another, all of them, or **I will type the path**; typing in the box chooses that for you. The path follows along if you change the build step, and the note under the box says whether it is certain or only the usual place. Each Save a build in an action needs its own name, so AEMU gives a second one the name `build-2`.

Other steps offer what the action and the repository already know, always with **I will type it** as well:

- **Which build** is also on the steps that publish a folder (GitHub Pages, S3, Google Cloud Storage, Azure, Cloudflare Pages, Netlify, FTP, Copy files to a server), on the three signing steps and on Google Play. Each lists only the builds it can use.
- **Fetch a build from an earlier job** lists the builds other jobs save, starts on the last one, and makes its job wait for that job.
- **Set up a language** offers the job's lists of versions. **Make a release** and **Add files to a release** offer the tag or release that started the action and tags made by earlier steps.
- **Build a Docker image** fills in the image name when Sign in to a container registry for GitHub is above it, and lists the repository's Dockerfiles. **Build an iPhone or Mac app** lists its Xcode projects. **Run commands** lists script files at the top of the repository.
- **Start another action** lists the repository's actions and branches. **Start a Scheduled Task in AEMU** lists the tasks on your runners. Branches and approval environments are lists too.
- **Insert a value**, under commands and messages, adds one of the action's own options, lists or settings, or a fact about the run such as its branch, number or link.

Each step has a switch to turn it off without removing it. **Run this step** can be: only if the steps before it worked, always, only after a failure, only on one branch, only if an option is ticked, or your own condition. **If it fails** can stop the action or carry on. Drag steps to reorder them. A step that needs a secret lets you pick one the repository has, or name a new one.

AEMU works out the permissions the action needs from its steps, such as writing to the repository for a release.

**Jobs**

An action starts with one job. **Add another job** adds more; each runs on its own machine. For each job you choose:

- The machine: Linux, Windows, Mac, or a self-hosted runner with labels.
- Which other jobs it waits for.
- Under **Several versions at once, and approval**: lists of values to run the job once for each (use one in a step as `${{ matrix.name }}`; **Run on several machines** adds a list of machines), and an environment whose reviewers must approve the job first.

**Secrets and settings every step can use** hands a secret, a variable or a fixed value to every step.

**Other repositories that get the same action**

**+ Copy to other repositories** opens a box with Organization, Repository and Branch. Pick one and press **Add**; it is listed, and the three lists clear for the next. The action is written to every repository in the list when you save. The list is kept inside the action, so editing it later from any of those repositories updates every copy.

**Saving**

- AEMU checks the file first and refuses one that is not valid, naming the line.
- If the action uses secrets that some of the repositories do not have, AEMU lists each secret with the repositories missing it. Type a value and AEMU sets it on each of those; leave one empty to skip it. GitHub never shows a secret's value again, so it cannot be copied from a repository that already has it.
- Every repository is tried, and **What happened** lists each one: added or updated, which secrets were set, or why it was refused.
- GitHub only lets you start an action by hand once its file is on the default branch.

**Editing an action**

- An action made in the builder opens with its steps as you left them. The file carries comment lines that start with `# aemu:`, which record them; GitHub ignores those lines.
- A step someone changed by hand in the file opens as a **Custom step** marked **Changed by hand**, shown as written, so nothing is lost. If something outside the steps was changed by hand, AEMU says so before you save over it.
- An action that was not made in the builder can be opened too. AEMU shows what it recognises as steps and keeps everything else as written, in Custom steps and in boxes of other settings. Comments in such a file are lost when you save it from the builder.

**Show the action file AEMU will write** shows the YAML at any time.

**New action from a template** and **New action from code** in the Action list are still there.

## The Repo tab

The Repo tab works like GitHub Desktop. It needs a copy of the repository on your PC. **On this PC**, under the three menus, lists every repository AEMU knows is on this PC, whichever organization it belongs to. A blue dot means it has changes you have not committed, an up arrow with a number means commits to push, and a down arrow means commits to pull. Choosing one switches the Organization and Repository at the top to match. If you pick a repository at the top that is not on this PC, the list goes back to **Choose a repository on this PC** until you clone it or say where it is. AEMU asks GitHub what is new for those repositories when you open the Repo tab and every five minutes while it is open; **Check GitHub for changes** at the bottom of the list does it at once. Nothing is pulled until you pull.

If the folder of a repository was moved, renamed or deleted, pick the repository at the top. **Clone again** puts a new copy back in the same place under the same folder name, spaces included. **It is already on this PC** points AEMU at the folder if you moved it.

Under **On this PC** is a small summary box with **Commit all**, **Push all** and **Pull all**, which work on every repository in that list at once:

- **Commit all** commits every change in every repository that has any, one commit each, using the summary in the box. The box keeps its text until you change it.
- **Push all** pushes every repository with commits to push. A branch that is not on GitHub yet is published.
- **Pull all** pulls every repository with new commits on GitHub.

Each one first shows how many repositories and accounts it covers, with a ticked list. Untick any you want to leave out this time; the numbers follow. Then it asks once more before doing anything. Push all and Pull all check GitHub first. Repositories it cannot do are listed with the reason, such as a merge waiting to be finished, or one that has to be pulled before it can be pushed. If a pull hits conflicts, AEMU says which repository, and you fix it there as usual.

### Get a repository onto your PC

Pick the repository at the top, open **Repo**, then:

- **Clone to this PC** downloads it into a folder you choose.
- **It is already on this PC** points AEMU at a folder you already have.
- **Clone from a web address (URL)** downloads any repository on GitHub you can open, including other people's public ones. Paste its address, such as `https://github.com/owner/name`. It is also in the **Add** menu, and needs no repository picked at the top.

AEMU remembers the folder next time. A repository that is not one of yours is added to the lists at the top for as long as its copy is on this PC. You can only push to it if its owner lets you.

A repository's wiki can be cloned the same way: paste the wiki's address, such as `https://github.com/owner/name/wiki`. It shows as `name.wiki`. A wiki has no actions, so only the Repo tab is useful for it.

### Make and send changes

1. Edit the files with any editor.
2. **Changes** lists every file that changed. Click one to see what changed on the right.
3. Untick any file you do not want in this commit.
4. Type a **Summary** (and a **Description** if you want) and click **Commit**.
5. Click **Push** to send the commit to GitHub. **Undo** takes back a commit that has not been pushed; its changes stay on your PC.

AEMU asks before it pushes or undoes anything. The **×** beside a file throws that file's changes away, after asking.

**History** lists earlier commits. Click one to see its files and changes. **Revert** adds a new commit that undoes it.

The line above the tabs shows the branch and how many commits are waiting to push or pull. The button beside it does whichever is needed.

### The three menus

- **Add:** create a new repository, add a folder that is on your PC, clone the selected repository, or clone one from its web address.
- **Repository:** push, pull, fetch, view on GitHub, show the folder, open it in Visual Studio Code or a terminal.
- **Branch:** new branch, rename, delete, compare with another branch, merge another branch in, publish, discard all changes.

To switch branch, use the **Branch** dropdown at the top while you are on the Repo tab.

### Create a repository

1. Choose where it should live in the **Organization** dropdown.
2. Open **Repo**, then **Add**, then **New repository**.
3. Type a name. GitHub does not allow spaces or other symbols, so AEMU turns them into dashes and shows the name it will use. Leave **Private** ticked unless you want it public.
4. Click **Create repository**. AEMU offers to clone it straight away.

The new repository starts with a README so actions can run in it straight away.

**Add a folder on this PC** also takes a folder that is not a repository yet, such as a project you already started:

1. Choose where it should live in the **Organization** dropdown, then **Add**, **Add a folder on this PC**, and pick the folder.
2. Check the name. The folder keeps its own name; only the name on GitHub gets dashes in place of spaces. Leave **Private** ticked unless you want it public.
3. Click **Create repository**. AEMU makes the folder a repository, adds a `.gitattributes` file if there is none, commits every file that `.gitignore` does not leave out as "Initial commit", and creates the empty repository on GitHub. If you already made an empty one with that name, AEMU uses it.
4. Choose **Push** to send it now, or **Not yet**. AEMU warns you if a file looks like a key or password. Choose **Not yet** if your actions need secrets first, add those, then click **Publish branch**.

GitHub refuses files over 100 MB. If there is one, AEMU names it and commits nothing.

### When AEMU asks for Git

AEMU has git built in, so there is nothing to install. Three things need the full Git program: large file storage (Git LFS), commit hooks, and repositories connected over SSH. If a repository uses one of these, AEMU tells you and links the download. Once Git is installed, AEMU uses it for that repository automatically.

### Merge conflicts

If a pull or merge runs into conflicts, AEMU lists the files. Fix them in your editor, then commit to finish. **Branch**, then **Abort the merge**, cancels it and throws away uncommitted changes.

## Live view

When **Video of the screen** is ticked in **AEMU options**, AEMU connects to the machine when the action starts. Click **Open screen**, under Start or on the run, to watch it as live video. **Close view** hides it without ending anything; click **Open screen** again to come back. Several runs can be connected at once; **Open screen** then lets you choose which one to watch.

- **Frames per second:** 1 to 20. Higher is smoother.
- **Quality:** 360p to 1080p. AEMU measures your connection when it connects and lowers the bitrate if the connection cannot carry the quality you picked. It warns you before you start if a combination is likely to stutter.
- Click or drag on the picture to tap or swipe. Type to send keys. This works on Android and on the Windows, macOS and Linux desktops. Apple simulators show the screen but do not take taps yet, and update only a few times a second.
- **Keep open (minutes)** is how long the device stays on. **Stop session** ends the live view sooner.
- The top of the live view shows the frame rate being sent, the picture size, the measured connection speed and the time left.
- The connection goes straight from your PC to GitHub's machine. On some networks, such as strict office firewalls, it cannot be made. The run still finishes.

**Headless** records without opening anything: the video (as `recording.mp4`) and the screenshots you ticked come back with the build when the run finishes.

**Screenshots** is separate. It saves a picture of the screen every few seconds and returns them as a build, with or without the video. It costs the machine very little, so it suits slow machines and is useful when you want to look through the pictures afterwards.

These options work for the AEMU session and for any action that contains AEMU's live view step. For other actions they are greyed out.

## The Schedule tab

**Schedule** runs things for you at set times. AEMU has to be running for this, in its window or in the tray, and the PC has to be on.

A **Scheduled Task** belongs to the repository and branch chosen at the top. It holds one or more **Scheduled Events**, which run in order from top to bottom.

**Make a task**

1. Pick the repository and branch at the top.
2. Click **Add**. A window opens.
3. Give the task a name, then click **+** to add events:
   - **Session:** runs the AEMU session or one of the repository's actions. Video and screenshots are recorded and come back with the build. The next event waits for the run to finish. Each Session event has its own **Organization**, **Repository** and **Branch**, which start as the task's and can be changed to any repository you can reach.
   - **Repository:** pull, push, merge another branch, or create a branch, on the copy of the repository on this PC. AEMU never forces. If a pull or merge hits a conflict, AEMU undoes it, stops the task and tells you. Each Repository event also has its own **Organization**, **Repository** and **Branch**. Leave Branch on "The branch that is checked out" to work on whatever branch the copy is on. If you pick a branch and the copy is on another one, AEMU switches to it, does the work and switches back; it refuses if there are changes that are not committed.
   - **Script:** runs a script on this PC (not on GitHub). Type its path, browse for it, drop it in, or click **Create** to write one.
   - **Wait:** choose **for** to pause for a number of milliseconds, seconds, minutes or hours, or **till** to pause until a time of day. If that time has already passed today, it waits until that time tomorrow.
   - **Notify:** sends a message to one of your notifications.
   - **Webhook:** listens for a call from another system. See **Webhooks** below.
   - **Send webhook:** calls another system, such as Slack, Discord or your own server.
   - **Saved Event:** reuses an event you saved earlier.
4. Each event has a **...** menu to duplicate, move, delete or save it as a Saved Event. Drag an event by its header to reorder. Click the arrow to minimise it.
5. For each event choose what happens if it fails: stop the task, or carry on.
6. At the bottom choose when it runs. **At a date and time** is the usual way; turn on **Repeat** to run it daily, weekly, monthly or on chosen days of the week. **When something happens on GitHub** starts it on a new commit, release, tag, pull request, merged pull request or finished action run. You can tick both, or neither.
7. Click **Save task**.

**On the schedule, or just saved**

The task list has two tabs, and a third, **Runner**, once you have added a runner. **Runner** lists the tasks that live on your runners; right-click one to edit it, run it or remove it from the runner. To move a task from this PC to a runner, right-click it and choose **Send to** and the runner's name. **On the schedule** holds tasks that run at a date and time. **Saved tasks** holds tasks with no date and time: they run when you start them, when a webhook calls, or when something happens on GitHub.

- Each task shows one line for when it runs: its next time, or what starts it, such as **When a commit is pushed**. **Not on the schedule** appears only when it has neither. Rest the mouse on a task to see its full name, when it runs, and its last run with how it went.
- To take a task off the schedule without deleting it, open its **...** menu and choose **Remove from the schedule**. It moves to Saved tasks.
- **Export** in a task's **...** menu saves the task as a `.aemu-task.json` file: its name, repository, branch, timing and every event, with scripts included. Keys and tokens are never put in the file: a webhook's header value and a webhook event's chosen keys are left out, and notifications and runners are recorded by name only.
- **Import**, beside **Add**, opens such a file in the task editor. Nothing is added until you press **Save task**. A note at the top lists what to fill in again, such as a header value, or a notification or runner that does not exist on this PC. If the file was made for a repository you cannot reach, AEMU offers the repository chosen at the top instead.
  - A file that carries scripts asks first, because they would run on this PC. AEMU puts them in its scripts folder under a new name if a different script of that name is already there; read each one before saving.
- To put a saved task on the schedule, choose **Add to the schedule** in its **...** menu. The task opens at **When it runs** with **At a date and time** ticked, ready for you to set the time and any repeat.

**See the schedule**

The right side shows what is coming up, as a **Calendar** or a **List**. Click a day to open it. Use the search box to find a task, and **Only this repository** to hide the others. Right-click any entry to edit, copy, run or delete it. Right-click a task in the list on the left for the same, plus **Show past runs** and **Turn off**.

## Webhooks

Webhooks let other systems start, stop and check your Scheduled Tasks, and let a task wait for another system or tell it something.

**Keys**

Open **Settings**, **Webhooks**. Every caller gets its own key.

1. Click **Add a key** and give it a label, such as "Build box".
2. Tick where it is valid: this PC, and any runner you manage. AEMU sends the key to those runners, and they keep only a scrambled form of it.
3. Choose which tasks it may use: any task, or only the ones you name.
4. Click **Make the key** and copy it. AEMU does not show it again.

**Revoke** removes a key everywhere. If a runner cannot be reached, AEMU keeps the change and retries every two minutes. After 10 wrong keys from one address, that address is refused for 15 minutes.

**Where calls arrive**

- **A runner:** `https://your-runner/hook`. This works from anywhere, and runs the tasks that runner holds.
- **This PC:** tick **Listen for webhook calls on this PC**. The address works from this PC and your own network only, while AEMU is running, and runs this PC's tasks.

**What a call can do**

The caller sends its key in a header named `X-AEMU-Key`. Add one of these to the end of the address:

| Call | Body | What it does |
|---|---|---|
| `POST /run` | `{"task": "name or ID", "values": {...}}` | Runs a task. Answers with a run number. |
| `GET /run/NUMBER` | | Says whether that run is running, waiting or done, and whether it worked. |
| `POST /stop` | `{"task": "name or ID"}` or `{"run": "NUMBER"}` | Stops a running task after its current event. |
| `GET /tasks` | | Lists the tasks this key may use. |
| `POST /enable` | `{"task": "name or ID", "on": true}` | Turns a task on or off. |
| `POST /event` | `{"event": "name", "values": {...}}` | Starts every task whose first Webhook event listens for that name, and lets waiting ones carry on. |
| `POST /send` | `{"task": {"name", "repo", "events": [...]}, "save": false}` | Runs a task sent in the call. |

A task's ID is shown at the top of its editor. A name only works if one task has it.

`/send` is refused unless the key has **May send its own tasks to be run** ticked. Tasks with scripts are refused unless **Those tasks may include scripts** is ticked as well. A script runs commands on the PC or runner that receives it, so keep such a key as safe as a password.

**The Webhook event**

Where you put it decides what it does:

- **First in the task:** a matching call starts the task.
- **Further down:** the task pauses there until a matching call arrives, then carries on. Set how long it waits before giving up. While it waits, the task shows **Waiting for a webhook call**, and its right-click menu has **Continue past the webhook**.

For each Webhook event you choose what it listens for (any call, a call with a name you choose, or GitHub's own webhooks), which keys may do it, and which values it accepts. Later events can use an accepted value by writing `{{name}}` in a session option, a Notify message or a Send webhook message. Values a caller sends that are not listed are dropped. Values reach your scripts only if you tick that on the event.

**GitHub's own webhooks**

Make a key with **This key is for GitHub's own webhooks** ticked. On GitHub open the repository's **Settings**, **Webhooks**, **Add webhook**, and enter a runner's address ending in `/hook/github`, content type `application/json`, and the key as the secret. AEMU checks GitHub's signature on every call. A runner has to keep this kind of key as it is, not scrambled, because the signature cannot be checked without it.

This makes GitHub triggers instant. **When something happens on GitHub** in a task needs no key or runner, but reacts within about a minute.

## Runners (optional)

AEMU runs everything on your computer. A **runner** is optional: an always-on copy of AEMU's engine, with no window, that you host yourself, usually in Docker on a small server. With one, Scheduled Tasks can run while your PC is off.

**Start a runner**

The runner lives in the `runner` folder, which stands on its own: it has everything needed to build it, so it can be its own repository. Its own README has the steps for Coolify and for plain Docker, and suggested PC or VPS specs (in short: 2 cores, 2 GB of memory and 20 GB of disk is comfortable; it idles at about 14 MB). In short, from inside that folder, with Docker installed:

```
docker compose up -d --build
docker compose logs
```

On Coolify, add the runner's repository with the Dockerfile build pack, expose port 4790, give it an `https://` domain and mount a volume at `/data`.

The runner's `engine` and `workflows` folders are copies of the app's own files. `npm run build` refreshes them, `npm run sync-runner` does it on its own, and `npm run check-runner` tells you whether they match. If you keep the runner somewhere else, add its path: `npm run sync-runner -- C:\path\to\runner`.

Put the runner behind HTTPS. AEMU refuses to pair with a runner on the internet over plain `http://`; plain `http://` is only accepted on your own computer or network.

**Pair it with AEMU**

1. In AEMU click **Settings**, then **Runners**, then **+**.
2. Enter a name and the runner's address.
3. Click **Generate**. AEMU shows a secret, which stays with AEMU, and a line starting with `AEMU_SECRET_HASH=`. Put that line in the runner's `.env` file, or in its Environment Variables on Coolify, and start or restart the runner.
4. Click **Pair**.
5. Click **Sign the runner in to GitHub**. AEMU shows a code; enter it on GitHub. The runner gets its own sign-in. Your computer's sign-in is never copied to it. The sign-in is kept through restarts, redeploys and times when GitHub cannot be reached; the runner keeps trying and carries on by itself. It only ends if GitHub cancels it, and the runner's card and Monitor then say when and why. GitHub keeps at most ten AEMU sign-ins for each person and cancels the one used longest ago when there are more. Signing out of AEMU on a computer frees that computer's; signing out a runner or the phone app does not, but you can clear old ones on GitHub under Settings, Applications, Authorized OAuth Apps, which signs AEMU out everywhere. To keep an always-on runner signed in without you, put a GitHub token in its `AEMU_GITHUB_TOKEN` setting: if its sign-in ever ends, it signs itself in again.

The runner only ever holds the hash, which cannot be turned back into the secret. Nobody can pair without the secret or a device key. Each address gets 5 pairing tries a minute; 10 wrong tries block that address for 15 minutes, and doing it again within 24 hours blocks it for 6 hours. Other addresses and paired devices are not affected, and the Monitor can lift a block. A runner with no secret set still prints a one-time pairing code in its log, as before.

**Keep it signed in**

A runner signed in with the code keeps that sign-in through restarts and redeploys, but GitHub can still cancel it. To keep an always-on runner signed in without you, give it a GitHub token of its own. The token belongs to your GitHub account and has nothing to do with AEMU's own sign-in.

1. On GitHub open **Settings**, **Developer settings**, **Personal access tokens**, **Tokens (classic)** and click **Generate new token (classic)**.
2. Tick the scopes `repo`, `workflow`, `read:org` and `user`. Choose when it expires; **No expiration** never needs replacing.
3. If the runner is signed in now, click **Sign out of GitHub** on its card in AEMU. The runner only uses the token when it is not signed in.
4. Put the token in the runner's settings as `AEMU_GITHUB_TOKEN`: a line in its `.env` file, or an Environment Variable on Coolify.
5. Restart or redeploy the runner.

What the runner does with it:

- **Whenever it is not signed in, it signs in with the token.** That is when it starts, and by itself if its sign-in ever ends while it is running.
- **If GitHub refuses the token,** it has expired or been deleted. The runner's card and Monitor say it needs a new one, and a fault notification is sent. Until you replace it you can click **Sign the runner in to GitHub** and use a code. The runner also tries the token again every 5 minutes.
- **If you sign the runner out from AEMU,** it stays signed out until it restarts or you sign it in again.
- **The Monitor shows** "backup token set" while a token is in the settings, or "backup token refused, it needs a new one".

The runner's log says `Signed in to GitHub with the token from AEMU_GITHUB_TOKEN` when it uses it.

`AEMU_OAUTH_SECRET` is a second, optional setting, for a runner signed in with the code. It holds the client secret of the GitHub app your copy of AEMU signs in with. With it the runner asks GitHub whether a sign-in was really cancelled before giving it up, and cancels its old sign-in on GitHub when it is signed out or signed in again; the Monitor then shows "sign-in checks on". It does nothing for a runner that signs in with a token. See the runner's settings below.

**More devices**

A computer paired with the secret is in charge of the runner. Click **Add a device** on the runner to make a key for another device; the key works once and for 15 minutes. On that device, choose **A device key** when adding the runner. A device added this way can use the runner but cannot add or remove devices or change the secret.

**Devices you added** lists them. **Revoke everywhere** removes a device from every runner. If a runner cannot be reached, AEMU keeps the revoke and sends it when the runner is back.

**Monitor**

Click **Monitor** on a runner. It opens a window showing what is running now, the runner's Scheduled Tasks, recent runs and paired devices. Recent runs are in a list of their own that scrolls and holds the last 200; two lists above it show only running or finished runs, or only those that succeeded, failed, were missed or were stopped. The line at the top also says whether a backup token is set or was refused, and whether sign-in checks are on. From it you can stop what is running, turn tasks on and off, run or remove them, revoke devices, clear the runner's cache of repository copies, refresh the secret, turn the runner's relay, video relay, ntfy server, webhooks and direct-connection checks on or off, and see or lift pairing blocks. The video relay's address is typed there too. Making and editing tasks stays in the Schedule tab.

**Use it in a Scheduled Task**

Once a runner is paired, the **+** menu in a task offers a **Runner** node. Events you add under it are sent to that runner.

- **Everything under one Runner node:** the whole task moves to the runner and is scheduled from there. It shows in your Schedule with the runner's name, and you can run, stop, turn off, edit and remove it from AEMU.
- **Only some events under a Runner node:** the task stays on your PC, which hands just those events to the runner when it reaches them.

On a runner, script events run on the server, repository events use the runner's own copy of the repository, and a Notify event sends from the server, so AEMU copies that notification's settings to the runner when you save the task.

**Runner settings** (environment variables)

| Name | What it does |
|---|---|
| `AEMU_NAME` | The name shown in AEMU |
| `AEMU_PORT` | Port to listen on (default 4790) |
| `AEMU_HOME` | Where it keeps its data (default `/data`; keep this on a volume) |
| `AEMU_SECRET_HASH` | The hash of the runner's secret. AEMU makes the line for you with **Generate** |
| `AEMU_PAIR_CODE` | Only used when no secret is set: your own pairing code, at least 8 letters or numbers |
| `AEMU_GITHUB_TOKEN` | Optional. A GitHub personal access token that keeps the runner signed in without you. The runner uses it whenever it is not signed in: when it starts, and by itself if GitHub ends its sign-in, trying again every 5 minutes until GitHub accepts it. If GitHub refuses the token because it expired or was deleted, the runner's card and Monitor in AEMU say it needs a new one, a fault notification is sent, and you can sign the runner in with a code until you replace it. A classic token needs the scopes `repo`, `workflow`, `read:org` and `user`. Signing the runner out from AEMU holds until the runner restarts or is signed in again |
| `AEMU_OAUTH_SECRET` | Optional. The client secret of AEMU's GitHub app, 40 letters and numbers. With it the runner asks GitHub whether a sign-in was really cancelled before giving it up, and cancels the old sign-in on GitHub when it is signed out or signed in again. Without it the runner gives up a sign-in only after GitHub has refused it for 15 minutes |
| `AEMU_VAULT_KEY` | 64 hex characters used to encrypt the runner's stored secrets; without it the runner makes its own key file in its data folder |
| `AEMU_PAIR_LIMITS` | Set to `off` to turn the pairing rate limit and address blocking off completely. For testing only; the runner prints a warning when it starts |
| `AEMU_PAIR_TRIES_PER_MINUTE` | Pairing tries each address gets a minute (default 5). Raise it while testing |
| `AEMU_PAIR_WRONG_TRIES` | Wrong tries before an address is blocked (default 10). Raise it while testing |
| `AEMU_STUN_PORT` | UDP port for direct-connection checks (default 3478; 0 turns them off) |
| `AEMU_STUN_HOST` | Name or address phones are told to use for those checks. Needed when the runner's domain goes through a proxy such as Cloudflare |
| `AEMU_TURN_HOST` | Optional. Fills in the video relay's address, which you can also type in the Monitor: a name or address that points straight at the runner, not through a proxy. See the runner's README |
| `AEMU_TURN_PORT` | UDP port the video relay listens on (default 3479) |
| `AEMU_TURN_PORTS` | UDP port range it hands out for video, as `low-high` (default `49160-49200`) |
| `AEMU_RELAY_KB_PER_SECOND` | Speed cap for each relayed link, each way (default 2048) |
| `AEMU_PROXIES` | How many proxies sit in front of the runner, so limits count the real visitor. Leave it unset: the runner measures it on start by calling its own public address, and the log says what it found. Set it only to fix the number by hand |
| `AEMU_PUBLIC_URL` | The runner's public address, used for that measuring. On Coolify it is found automatically |
| `AEMU_EXTRA_CA` | Path to an extra certificate to trust, for networks that inspect HTTPS |

## Building and releasing from GitHub

Six workflows in `.github/workflows` build and test AEMU on GitHub's machines. Run them from the repository's **Actions** tab, or from AEMU itself.

**Windows build** (`release-windows.yml`)

- Builds the installer, the MSI and the plain `.exe`, and keeps them with the run for 14 days.
- The build uses the exact version in `src-tauri/tauri.conf.json`, such as `0.2.0`. Raise it before each release. If that version is already released, the run's number replaces the third part so nothing is overwritten, and the run says so. It also warns you when the version is lower than the newest release, because installed copies are only offered higher ones.
- Tick **Publish this build as a release** to create a release named after that version, such as `v0.2.0`, with those three files attached.
- The release gets a change log: what each download is, then every commit since the previous release. Text you type in **Extra text** goes at the top.
- With the `TAURI_SIGNING_PRIVATE_KEY` secret in place, the release also gets `latest.json`, the signed list that installed copies of AEMU read to find updates. Without the secret the build still works, with a warning, and nobody is offered it as an update.
- The secret `AEMU_OAUTH_SECRET` must hold the client secret of AEMU's GitHub app. The release builds stop at once without it, because the normal sign-in needs it. On your own computer, set it as an environment variable or put it in `keys/oauth-client-secret.txt`, which git ignores; a build without it can only sign in with a code.

**Linux build** (`release-linux.yml`)

- Builds a `.deb`, an `.rpm` and an AppImage, and keeps them with the run for 14 days.
- With **Add this build to a release** ticked, it attaches them to the newest release, builds with that release's version, and adds them to its list of downloads and to `latest.json`. Type a release name to use another one.
- Run the Windows build with the release box ticked first, so the release exists.

**Mac build** (`release-macos.yml`)

- Builds one `.dmg` that runs on both Apple silicon and Intel Macs, and keeps it with the run for 14 days.
- With **Add this build to a release** ticked, it attaches the file to the release for this version and adds it to the list of downloads, the same way as the Linux build.
- Without Apple signing secrets the build is not checked by Apple, and macOS blocks it the first time it is opened. The release notes then tell people to allow it in System Settings, Privacy & Security.
- To have it signed, add the repository secrets `APPLE_CERTIFICATE` (a Developer ID Application certificate, exported as `.p12` and base64 encoded), `APPLE_CERTIFICATE_PASSWORD` and `APPLE_SIGNING_IDENTITY`. To have Apple check it as well, also add `APPLE_ID`, `APPLE_PASSWORD` (an app-specific password) and `APPLE_TEAM_ID`.
- Run the Windows build with the release box ticked first, so the release exists.
- **Machine to build on** is normally `macos-latest`. If a run waits 15 minutes and is cancelled without starting, GitHub had no Mac free; run it again later or pick `macos-15-intel`, which builds the same universal app more slowly.
- Tick **Send a Mac App Store build to TestFlight** to also build the sandboxed App Store version and upload it. This is a second job; the `.dmg` is built as before.
  - It needs the secrets `APPLE_API_ISSUER`, `APPLE_API_KEY_ID`, `APPLE_API_PRIVATE_KEY` and `APPLE_TEAM_ID`: the same App Store Connect key and team the iPhone build uses.
  - The bundle ID is `app.aemu.ios`, so the build lands on the same app record as the iPhone app. Set the repository variable `MAC_BUNDLE_ID` to use another.
  - Each run asks Apple for a distribution certificate, an installer certificate and a provisioning profile, and removes all three from the Apple account when it ends. Apple allows only a few distribution certificates at once, so the run fails at that step if the account is already at its limit.
  - The build number is the run number.

**Connection test** (`test-connection.yml`)

- Checks from one of GitHub's machines (a Mac by default) that the public relay and a runner can be reached the way a phone reaches them. It runs `scripts/test-connection.mjs`, which also runs on any computer with Node 22 or later.
- **Public relay:** the test waits as a computer, joins as a phone, links the two, passes messages both ways and times them, then tries the direct-connection check over UDP.
- **Runner:** it asks the runner's relay for a made-up computer, as a phone does, and expects to be told none is waiting. With `AEMU_TEST_RUNNER_TOKEN` set to a paired device's token it does the full link instead.
- Addresses come from secrets, so they never show in the log: `AEMU_TEST_RELAY_URL`, `AEMU_TEST_RUNNER_URL`, and `AEMU_TEST_RELAY_KEY` if the relay has an access key.
- A relay that checks purchases answers the phone side with a request for proof. The test reports that as a note, since it has no purchase to show.

**Action builder demo video** (`builder-video.yml`)

- Records a captioned 1080p video of an action being built: opening the builder, choosing when and where it runs, a tour of every group of steps, adding steps, and the finished file. It is an MP4 with no sound.
- Uses the same `SCREENSHOT_TOKEN` secret as the screenshots action. The video shows that account's name and picture, and the repository's runs.
- **Repository** is `owner/name`. A repository with a project AEMU recognises, such as one with a `package.json`, shows its automatic set-up best.
- It stops at the last question and adds nothing, unless **Really add the finished action** is ticked.
- The video is in the **AEMU-builder-video** download on the run. If the recording fails, a picture of where it stopped is there instead.

**Mac App Store screenshots** (`mac-screenshots.yml`)

- Builds a test copy of AEMU, opens its real screens in a browser the size of a Mac window, signs in, picks the repository you name and saves five pictures: the runs list, a run's details, the schedule, the task editor and Settings, Notifications.
- Needs one repository secret, `SCREENSHOT_TOKEN`: a GitHub token that can read the repository to show. The pictures show that account's name and picture, and the repository's runs.
- **Repository** is `owner/name`. **Action** is optional: a file name such as `build.yml`, shown picked.
- **Picture size** is one of the four sizes App Store Connect accepts for a Mac app; `2880x1800` is the sharpest. The files are PNG with no transparency.
- **Add sample Scheduled Tasks and notifications** fills the schedule and Settings with made-up examples so those screens are not empty. They exist only in the test copy on GitHub's machine.
- **Machine** is a Mac by default, so the text and controls look as they do on a Mac. Pick `windows-latest` if no Mac is free; the layout is the same but the font is Windows's.
- The pictures show the app's contents without the macOS window frame. They are in the **AEMU-mac-screenshots** download on the run.
- To run it on your own computer: `npm install --no-save playwright`, `npx playwright install webkit`, build the test copy with `cargo build --manifest-path src-tauri/Cargo.toml`, then set `SHOT_TOKEN` and `SHOT_REPO` and run `node scripts/mac-screenshots.mjs`.

## Updates

AEMU checks GitHub for a newer release when it opens and every hour while it is running. When there is one it asks: **Update and restart** downloads it, checks its signature, installs it and opens AEMU again; **Later** leaves it until you open AEMU again or press **Check for update** in Settings. The line at the top of Settings, General shows your version and has **Check for update**. **Updates**, further down, has a switch for the automatic check and **Get pre-release builds too**.

- The Windows installer copy, the Mac `.dmg` copy and the Linux AppImage update themselves.
- The no-install `AEMU.exe`, the MSI copy and the `.deb` and `.rpm` copies cannot replace themselves, so AEMU tells you a new version exists and opens its download page.
- The Mac App Store copy is updated by the App Store and never checks.
- A release marked as a pre-release is only offered when **Get pre-release builds too** is ticked.

Updates are signed. The public half of the key is in `src-tauri/tauri.conf.json`; the private half must be the repository secret `TAURI_SIGNING_PRIVATE_KEY`, and must never be committed. If that key is lost, copies already installed cannot be updated and have to be reinstalled by hand, so keep a copy of it somewhere safe. `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` is only needed if the key was made with a password.

A build made on your own computer with `npm run build` is version `0.3.0` and has no update files, so it is always offered the newest release.

## Console

Every run in the list has a **Console** button, whatever action it came from. It shows the run's jobs and their steps as they start, pass or fail, with how long each took, and updates every few seconds while the run is going. When a job finishes, its full console text appears: commands, groups, warnings and errors are marked, and **Go to the first error** jumps to where it went wrong. GitHub only releases a job's console text when that job ends, so while a job is running you see its steps, not its lines.

## Secrets and variables

Many actions need values that do not belong in the code, such as signing keys and tokens. Pick a repository, then click **Secrets and variables** above the repository list.

- **Where:** the whole repository, or one of its environments. A value in an environment wins over the same name in the repository. **New environment** creates one.
- **Secrets:** for passwords, keys and tokens. AEMU encrypts the value on this PC with the repository's own key before sending it. GitHub never shows a secret again, and neither can AEMU; you can replace it or delete it.
- **Variables:** for settings that are not secret, such as a bundle ID. Their values are shown and can be changed.
- **Copy for an action** copies the text an action uses to read the value, such as `${{ secrets.NAME }}` or `${{ vars.NAME }}`.

The normal AEMU sign-in can do all of this. A token you made yourself needs the Secrets, Variables and Environments permissions. On private repositories, environments need a paid GitHub plan.

## Remote control from a phone (optional)

AEMU on this PC can be controlled from the AEMU phone app. It is off unless you turn it on.

**Turn it on**

1. Click **Settings**, then **Remote control**, and tick **Let paired phones control AEMU on this PC**.
2. Click **+**, name the phone, and click **Show the pairing code**. Scan the QR code with the phone app, or copy the code and paste it there. The code works once and for 15 minutes.

Windows may ask once whether AEMU may accept connections. Allow it on private networks so a phone on your Wi-Fi can connect directly.

**What a paired phone can do**

What you can do in AEMU: start and watch sessions, manage the schedule, work with the repositories on this PC, browse and edit their files, and clone a repository to this PC. A phone cannot change this PC's sign-in, pair other phones, change these settings, or read a runner's secret. Because Scheduled Tasks can run scripts, only pair phones that are yours.

**How the phone reaches the PC**

1. The local network, when both are on the same one.
2. A direct connection across the internet.
3. If that has not worked after 3 seconds, a relay as well. The phone moves to the direct connection if it comes up later.

Everything is encrypted between the phone and the PC with a key they swap in the pairing code. A relay passes the data along and cannot read it.

**Watching a live screen away from home**

A live screen connects your viewer straight to GitHub's machine. On some networks, mobile data above all, no direct path exists and the screen cannot connect. A runner of your own can carry the video instead: set up its video relay (see the runner's README), then turn it on in the runner's Monitor. AEMU uses it automatically for any live screen that cannot connect directly. The public relay does not carry video.

**Relay**

- **Public relay:** used unless you choose otherwise. This copy of AEMU says so on the Remote control page if no public relay has been set up in it yet.
- **Private relay:** any runner you paired with its secret can be the relay. Choose **Private relay** and pick the runner. Tick **Always use my private relay** to skip the local and direct tries.

**Revoke** next to a phone cuts its connection at once and removes it.

## Settings

Click **Settings** at the top right.

- **General:** what to do with a task that was missed while AEMU was closed (skip it, run it at the next start, or skip it and notify you), starting AEMU with the computer, your editor, the downloads folder, and the default frame rate and quality.
- **Notifications:** click **+** to add email, Slack, Discord, Microsoft Teams, Zoom Team Chat, Telegram, a text message (SMS), ntfy, Pushover, a webhook, a desktop notice or a paired device. You can add several of each. Tick what each one is told about: faults, workflow errors, repository errors, build success, run success, repository success and log on. Tick **Use in Scheduled Tasks** to let a Notify event send to it. Under **For**, leave the switch on **All repositories**, or turn it to **Selected repositories** and tick the ones you want in the list; the notification is then sent only for events in those repositories, and a Notify event in a task for another repository is skipped. Log on is not about a repository, so it is always sent. **Test** sends a test message and shows the result on the notification; for a webhook it shows what the server answered. A webhook's API key typed on its own is sent as `Authorization: Bearer` followed by the key; type a whole header value such as `Basic abc123` to send something else. Emails are sent as a styled message with the AEMU banner, a coloured label for the kind of event, the details, and a button to the repository on GitHub when one is named. A plain-text copy is included for mail apps that do not show styled mail.
  - **Text message (SMS):** sends a real text to one or more phone numbers through your own [Twilio](https://www.twilio.com) account. Enter the Account SID and Auth Token from the Twilio console, the Twilio number to send from (or a Messaging Service SID), and the numbers to text, separated by commas. US numbers may leave off the +1; others need the country code. Twilio charges your account for each text, and in the US a new Twilio number must be registered or verified with Twilio before carriers deliver its texts. Texts are cut to 600 characters.
  - **Zoom Team Chat:** in Zoom add the Incoming Webhook app, then type `/inc connect` and a name in the channel. Zoom sends you an endpoint address and a verification token; enter both.
  - **ntfy:** choose the server: ntfy.sh (free and public), one of your runners, or another server whose address you type. In the ntfy app subscribe to the same topic; for a runner or another server tick "Use another server" there and enter its address. Anyone who knows a topic can read its messages, so make it long and hard to guess.
  - **Paired device:** sends the notice to AEMU on a phone paired with this PC under Remote control. Choose the phone from the list. If the phone has allowed notifications in the AEMU app, the notice is sent to it as a push through AEMU's relay and Apple (iPhone) or Google (Android), and arrives even when the app is closed; the notice's title and text pass through both to get there. Otherwise, or if the push cannot be sent, the phone gets it the next time AEMU is open and connected, and up to 100 notices wait for it.
- **Runners:** pair, check, sign in, monitor and remove runners, add devices to them, and revoke a device from one runner or from all of them.
- **Remote control:** let paired phones control AEMU on this PC, choose the relay, and pair or revoke phones.
- **Authorised devices:** phones and tablets paired with this computer, with **Revoke**. This stays empty until the mobile app exists.

Passwords and webhook addresses are kept in the computer's secure store (Windows Credential Manager, macOS Keychain or the Linux keyring), not in a file. Tasks, history and settings are kept in a database file in the `.aemu` folder in your home folder.

## Runs and builds

Right-click a run for its actions: open its screen, download or show its builds, view it on GitHub, copy its link, or cancel it. Changed files and commits on the **Repo** tab have right-click menus too. Files: open in your editor, show in Explorer, copy the path, add to `.gitignore`, ignore all files with that ending, and discard. Commits: revert, cherry-pick onto another branch, create a branch or a tag from it, check it out, reset to it, change the latest commit's message, squash the latest commit into the one before, copy its ID, and view it on GitHub.

The **Runs and builds** panel lists recent runs for the selected repository and shows whether each one is waiting, running, finished or failed.

- Use the first dropdown at the top of the panel to show the runs of one action only.
- Use the dropdown beside it to show only **Queued**, **Running**, **Succeeded**, **Cancelled** or **Failed** runs. It searches GitHub too, so older runs that are not in the recent list also show. Queued includes runs waiting for approval, and Failed includes runs that timed out or could not start. It works with both **Show all** choices.
- Click **Download build** on a run to save what it produced. A run with several builds shows **Builds** instead: it opens a list with a **Download** button for each one and **Download all** at the top.
- Tick **Download builds automatically when a run finishes**, above **Start**, to have AEMU save them by itself while it is open or in the tray.
- Click **Downloads folder** to open where they are saved: the `AEMU` folder inside your Downloads folder.
- Click **Refresh** to update the list.

GitHub deletes builds after a while. Those show as **Expired**.

## What it costs

AEMU is free. The machines are GitHub's, and GitHub's normal Actions pricing applies:

- **Public repositories:** free.
- **Private repositories:** each run uses minutes from your GitHub plan. Linux counts at the normal rate, Windows counts double, and macOS counts ten times. iOS, iPadOS, tvOS, watchOS and visionOS sessions all run on macOS machines.

Keep capture times short on private repositories.

## Privacy

- AEMU has no accounts, and collects nothing about you.
- Your sign-in is kept in your computer's own secure store.
- AEMU talks to GitHub directly, and to the notification services, runners and phones you set up.
- When a phone and a PC connect through a relay, what they send is encrypted between them and the relay cannot read it.

The full policy is at [aemu.app/privacy](https://aemu.app/privacy).

## Build it yourself

You need [Node.js](https://nodejs.org) and [Rust](https://rustup.rs).

```
npm install
npx tauri build
```

The app and installers appear in `src-tauri/target/release`.
