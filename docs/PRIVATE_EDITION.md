# Local appearance flag

The optional first-run name screen accepts a first name written in Arabic. It appears on fresh installations and the first upgraded launch, and can be reopened from Settings after skipping. Existing workout history is unaffected.

The match is checked inside the mobile app, works without internet, never contacts an API, and persists the warm appearance and welcome acknowledgement in device-local secure storage. A nonmatching name continues to standard GAIN. The approved spelling is exact: diacritics are ignored, but the final Arabic letter is not folded.

This is an appearance-only flag, not authentication or access control. Name and welcome literals are represented without plaintext identifying copy in source, but are recoverable from the client. Any device entering the matching name can enable the appearance; there is no global one-device limit. No Worker deployment, token, or server configuration is required. The retired claim migration remains in migration history to avoid rewriting it; the app does not depend on it.

## Release verification
- Confirm fresh install and upgrade with existing workouts, skip and Settings retry.
- In airplane mode, enter the approved name, verify the exact welcome, tap continue and restart; verify the theme remains and the greeting does not repeat.
- Check an incorrect final Arabic letter and a different name remain in standard GAIN.
- Test on two devices independently; neither reserves the flag for the other.
- Verify TestFlight build contains the merged commit, and perform actual iPhone visual checks before calling it verified.
