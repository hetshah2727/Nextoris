# nextoris.foo.ng registration

Prepared on 27 December 2026.

## Current state

- The existing Nextoris production deployment on Vercel is READY.
- The deployment serves the Nextoris page successfully (HTTP 200 through authenticated Vercel access).
- `nextoris.foo.ng` is attached to the existing Vercel project.
- `nextoris` was absent from the upstream foo.ng registry when checked.
- DNS ownership verification and the foo.ng maintainer's approval are pending.
- No registration pull request has been submitted yet.

## Submit the registration

1. Fork https://github.com/Pokymon/foo.ng using the GitHub account that will own the registration.
2. Apply `registration.patch` to the current upstream `subdomains.json`, or add the single `nextoris` entry shown in `pull-request.md`. Preserve all existing registrations.
3. Open a pull request to `Pokymon/foo.ng` with the title `Register nextoris.foo.ng` and the body from `pull-request.md`.
4. The foo.ng maintainer must publish both the CNAME and the TXT verification value. The TXT belongs at `_vercel.foo.ng`, exactly as returned by Vercel.

The CNAME target is the project-specific value recommended by Vercel. The TXT value is a public DNS ownership challenge, not an application secret.

## After approval

1. In the Nextoris Vercel project, open Settings > Domains > nextoris.foo.ng and refresh/verify its configuration.
2. Wait for Vercel to provision HTTPS, then open https://nextoris.foo.ng.
3. Verify the page, projects, and chat connection. DNS and TLS have not been tested on the custom domain while registration is pending.

The Vercel project currently applies Vercel Authentication to Vercel URLs but excludes custom domains. This registration does not add application authentication. Review access to the coding backend before sharing the custom URL publicly.

## References

- Registration instructions: https://github.com/Pokymon/foo.ng#readme
- Vercel project: https://vercel.com/hetshah2727/nextoris
