# Don't Be Michael v0.7.8

**An AI office for your small business.** Pick your kind of business, pick your team, and Michael, your office manager, runs the floor while you run the business.

## What's new in 0.7.8

- **The people you work with can open your office.** Add someone in Settings, People, pick what they run and what they can only view, and send them a code. They see your actual office, with only their part of it.
- **Each person decides for their own agents.** Their cards wait for them. Money and anything suspicious stay yours, and a list shows who decided what.
- **From outside the office, only if you allow it.** What passes through our relay is encrypted, and we can't read it. See [Privacy](https://dontbemichael.com/privacy#outside).
- **A password or card number written in an email waits for your yes.** The card marks the part that needs a look. When someone else decides for an agent, its email with one in an attached file still comes to you.
- A slow computer's background checks get time to start, and a held calendar invite shows its place once.
- The office itself needs a Mac, or a Linux computer with bubblewrap and socat. People can join from Mac, Windows or Linux. Invite only people you trust.

Every feature, release by release: [docs/FEATURES.md](https://github.com/agentvivekkumar/dontbemichael/blob/main/docs/FEATURES.md)

## Download

| Platform | Download |
|---|---|
| Mac (Apple Silicon and Intel) | [`Dont-Be-Michael-0.7.8-mac-universal.dmg`](https://github.com/agentvivekkumar/dontbemichael/releases/latest/download/Dont-Be-Michael-0.7.8-mac-universal.dmg) |

<!-- windows -->
**Windows 11 (x64):** [`Dont-Be-Michael-0.7.8-win-x64-setup.exe`](https://github.com/agentvivekkumar/dontbemichael/releases/download/v0.7.8/Dont-Be-Michael-0.7.8-win-x64-setup.exe). ARM PCs aren't supported. It is signed by Vivek Kumar. While Windows is still getting to know a new signature, it may say **Windows protected your PC**: click **More info**, check the publisher reads Vivek Kumar, then click **Run anyway**.
<!-- /windows -->

<!-- linux -->
**Linux (x64):** for Ubuntu and Debian, [`Dont-Be-Michael-0.7.8-linux-x86_64.deb`](https://github.com/agentvivekkumar/dontbemichael/releases/download/v0.7.8/Dont-Be-Michael-0.7.8-linux-x86_64.deb). For other distributions, [`Dont-Be-Michael-0.7.8-linux-x86_64.AppImage`](https://github.com/agentvivekkumar/dontbemichael/releases/download/v0.7.8/Dont-Be-Michael-0.7.8-linux-x86_64.AppImage). It needs Ubuntu 24.04, Debian 13 or a system as new.
<!-- /linux -->

[Source code (zip)](https://github.com/agentvivekkumar/dontbemichael/archive/refs/tags/v0.7.8.zip) · [Source code (tar.gz)](https://github.com/agentvivekkumar/dontbemichael/archive/refs/tags/v0.7.8.tar.gz)

## Installing on your Mac

1. Open the downloaded `.dmg` and drag **Don't Be Michael** into your Applications folder.
2. Open it from Applications. The first time, macOS asks if you're sure you want to open an app downloaded from the internet. Click **Open**.

You only do this once. The app is signed with an Apple Developer ID and notarized by Apple.

You also need [Claude Code](https://docs.claude.com/en/docs/claude-code) installed and signed in.

When a new version comes out, the app tells you and links to the download. Install it the same way.

**On 0.2.5 or older?** Those versions can't install signed updates on their own: Restart to update keeps coming back. Download the `.dmg` above and install it the same way, once. Updates work as usual after that.

<!-- linux -->
## Installing on Linux

- **Ubuntu or Debian:** open the `.deb` with your software installer, or run `sudo apt install ./Dont-Be-Michael-0.7.8-linux-x86_64.deb` in the folder you downloaded it to.
- **Other distributions:** make the AppImage executable with `chmod +x Dont-Be-Michael-0.7.8-linux-x86_64.AppImage`, then run it. Some systems need FUSE (`libfuse2`) first. On Ubuntu 23.10 and later the AppImage does not start; use the `.deb` there.

When a new version comes out, the app offers it. Installing a `.deb` update asks for your password.
<!-- /linux -->
