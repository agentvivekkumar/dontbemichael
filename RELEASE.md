# Don't Be Michael v0.7.8

**An AI office for your small business.** Pick your kind of business, pick your team, and Michael, your office manager, runs the floor while you run the business.

## What's new in 0.7.8

- **KPIs, a new tab that shows how the business is doing.** Pick a team member and see the work they handle: sales, who owes you, quotes waiting, unhappy customers, emails that wait for an answer, stock and more. Michael's page is the whole company.
- **Nothing to set up.** No CRM, email or target is needed. Tell Michael "Lee paid 1,200" and it counts. Each team member decides what is worth following in its job and checks it once a week. You can move or turn off that weekly check in Schedules.
- **A secret never leaves by email without your yes.** An email or calendar invite to someone outside the business that holds a password or key, a card number, a government ID number or an access code waits on Needs you, and the card says what it holds.
- **Several jobs in one team member count as several.** "Sales and Marketing" is now read as both.
- **A busy computer's checks get time to start.** A reply no longer shows "parts not checked" because Claude was slow to start.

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
