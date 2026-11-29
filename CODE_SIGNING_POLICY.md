# Code signing policy

Releases are not code-signed yet. Each release lists the SHA-256 of its exe at the end of the release notes,
so you can check that the file you downloaded is the one built by GitHub Actions.

## What will be signed

Once signing is set up, only `EasyTierLister.exe` from the [releases](https://github.com/AOHTAIINIA/EasyTierLister/releases) of this repository.
It is built by GitHub Actions ([build.yml](.github/workflows/build.yml)) from the source code of the tagged release.
Nothing built on a personal computer will be signed.

The app contains no third-party binaries except the Microsoft WebView2 SDK libraries
(`Microsoft.Web.WebView2.Core.dll`, `Microsoft.Web.WebView2.WinForms.dll`, `WebView2Loader.dll`),
downloaded from nuget.org during the build and checked against a pinned SHA-256.
The only value not in the repository is the Google OAuth client of the app ("Desktop app" client, used for Google Drive sync).
It is kept as a repository secret and added at build time.

## Team roles

- Committers and reviewers: [AOHTAIINIA](https://github.com/AOHTAIINIA)
- Approvers: [AOHTAIINIA](https://github.com/AOHTAIINIA)

All team members use multi-factor authentication for GitHub.

## Privacy policy

This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it:

- Google Drive sync, only after the user signs in with Google. Tier lists go to the user's own Google Drive.
- When the user adds a YouTube, Spotify, SoundCloud or Vimeo link, the app asks that service for the title and cover of that link.
- Durak with a friend, only when the user creates or joins a room: moves, nicknames and the room creator's deck (card titles and small pictures) pass through the bot server and are kept in memory until the room closes.

The full privacy policy is in the app (Settings → Privacy).
