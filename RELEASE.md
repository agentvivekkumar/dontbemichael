# Don't Be Michael v0.7.2

**An AI office for your small business.** Pick your kind of business, pick your team, and Michael, your office manager, runs the floor while you run the business.

## What's new in 0.7.2

- **A new office shows you what to do first.** Needs you opens with the tour and Michael's first note, and an office with no team has a Hire button right on the floor.
- **Adding a business leaves your others alone.** It asks only about the new business. Before, clicking through its setup moved every team to Opus. If your model changed after you added a business, pick it again in Michael's panel.
- **Reply cards show the right person's email.** In a group conversation the card shows the email being answered and what that person asked, and names anyone the reply leaves out.
- **Pick your industry from a list.** Your team works from it. If you chose Something else, setup offers a team made for it when there is one. An office already set up is asked once.
- **Your street number and suite stay.** Picking a suggested address used to replace what you had typed.
- Open at login is now in Settings, General, on Mac and Windows.
- Setup asks for your public email. The weekly business count now has your industry, the owner's name and that email, so we can contact you about the app and nothing else. An office already set up is asked first. See [TELEMETRY.md](https://github.com/agentvivekkumar/dontbemichael/blob/main/TELEMETRY.md#which-businesses-run-the-office).

Every feature, release by release: [docs/FEATURES.md](https://github.com/agentvivekkumar/dontbemichael/blob/main/docs/FEATURES.md)

## Download

| Platform | Download |
|---|---|
| Mac (Apple Silicon and Intel) | [`Dont-Be-Michael-0.7.2-mac-universal.dmg`](https://github.com/agentvivekkumar/dontbemichael/releases/latest/download/Dont-Be-Michael-0.7.2-mac-universal.dmg) |

<!-- windows -->
**Windows 11 (x64):** [`Dont-Be-Michael-0.7.2-win-x64-setup.exe`](https://github.com/agentvivekkumar/dontbemichael/releases/download/v0.7.2/Dont-Be-Michael-0.7.2-win-x64-setup.exe). ARM PCs aren't supported. It is signed by Vivek Kumar. While Windows is still getting to know a new signature, it may say **Windows protected your PC**: click **More info**, check the publisher reads Vivek Kumar, then click **Run anyway**.
<!-- /windows -->

<!-- linux -->
**Linux (x64):** for Ubuntu and Debian, [`Dont-Be-Michael-0.7.2-linux-x86_64.deb`](https://github.com/agentvivekkumar/dontbemichael/releases/download/v0.7.2/Dont-Be-Michael-0.7.2-linux-x86_64.deb). For other distributions, [`Dont-Be-Michael-0.7.2-linux-x86_64.AppImage`](https://github.com/agentvivekkumar/dontbemichael/releases/download/v0.7.2/Dont-Be-Michael-0.7.2-linux-x86_64.AppImage). It needs Ubuntu 24.04, Debian 13 or a system as new.
<!-- /linux -->

[Source code (zip)](https://github.com/agentvivekkumar/dontbemichael/archive/refs/tags/v0.7.2.zip) · [Source code (tar.gz)](https://github.com/agentvivekkumar/dontbemichael/archive/refs/tags/v0.7.2.tar.gz)

## Installing on your Mac

1. Open the downloaded `.dmg` and drag **Don't Be Michael** into your Applications folder.
2. Open it from Applications. The first time, macOS asks if you're sure you want to open an app downloaded from the internet. Click **Open**.

You only do this once. The app is signed with an Apple Developer ID and notarized by Apple.

You also need [Claude Code](https://docs.claude.com/en/docs/claude-code) installed and signed in.

When a new version comes out, the app tells you and links to the download. Install it the same way.

**On 0.2.5 or older?** Those versions can't install signed updates on their own: Restart to update keeps coming back. Download the `.dmg` above and install it the same way, once. Updates work as usual after that.

<!-- linux -->
## Installing on Linux

- **Ubuntu or Debian:** open the `.deb` with your software installer, or run `sudo apt install ./Dont-Be-Michael-0.7.2-linux-x86_64.deb` in the folder you downloaded it to.
- **Other distributions:** make the AppImage executable with `chmod +x Dont-Be-Michael-0.7.2-linux-x86_64.AppImage`, then run it. Some systems need FUSE (`libfuse2`) first. On Ubuntu 23.10 and later the AppImage does not start; use the `.deb` there.

When a new version comes out, the app offers it. Installing a `.deb` update asks for your password.
<!-- /linux -->
