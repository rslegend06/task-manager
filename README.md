# Tasks

A mobile-first task manager inspired by iOS Reminders. It uses plain HTML, CSS, and vanilla JavaScript with no build step or third-party requests. It can also be installed as a Progressive Web App (PWA) and keeps a cached copy for offline use.

## Run

Open `index.html` directly for ordinary browser use. Tasks, lists, and filter preferences are saved in that browser's local storage.

## Install

Installable PWAs must be served from HTTPS. `localhost` works for desktop testing; opening the file directly with `file://` does not enable installation or offline caching.

For desktop testing, run this from the project folder:

```sh
python -m http.server 8000
```

Then open `http://localhost:8000` in Chrome or Edge and choose **Install Tasks** from the browser menu or address bar.

For a phone, host this folder at an HTTPS address. On iPhone, open the address in Safari, tap **Share**, then **Add to Home Screen**. On Android, open it in Chrome and choose **Install app** or **Add to Home screen** from the menu.

The installed app stores tasks on that device and at that site address. It does not sync task data between devices. When moving from a `file://` copy to an HTTPS address, the new address gets its own local storage.

## Features

- Add, edit, complete, search, sort, and delete tasks, with notes, due dates, and priorities.
- Filter by list and task status; clear completed tasks with confirmation.
- Create, rename, recolor, and delete lists. Deleted-list tasks move to Uncategorized.
- Light and dark appearance follows the device setting; the layout adapts from phone to desktop.
- Installable home-screen app with an offline cache for the app files.
