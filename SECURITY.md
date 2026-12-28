# Security policy

Students' BMU is a prototype of a student portal. It is not connected to any real university system.

## Which version

Only the latest release is looked after. It is the one running at https://bhrmv13.github.io/students-/.

## How to report a problem

Please do not open a public issue about a security problem. Use the private form instead:
[Report a vulnerability](https://github.com/bhrmv13/students-/security/advisories/new).

Say what you found, on which page, and how to repeat it. Only you and the maintainer can read the report.
Please do not include real passwords or anyone's personal data.

This is a small prototype, so there is no fixed response time.

## What is already known

The portal has two modes. With `messenger_url` set in `data/config.json`, the server in `server/` checks every sign-in and
holds the private data; please do report anything that gets around it. While it is empty the portal is a demo with
invented people, and there is no need to report these points:

- Signing in is a page boundary, not a security boundary. Passwords are compared in the browser.
- The demo accounts and their passwords are public.
- The authenticator code is always `123 456`.

Reports about personal data, or about anything that could harm a visitor, are always welcome.
