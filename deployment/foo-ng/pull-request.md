## Register nextoris.foo.ng

Nextoris is a voice and chat interface for a coding assistant.

- Source: https://github.com/hetshah2727/Nextoris
- Hosting: Vercel
- Existing deployment: https://nextoris.vercel.app
- Requested subdomain: nextoris.foo.ng

Please add this CNAME entry to `subdomains.json`:

```json
"nextoris": "acf3d259d74e0bdf.vercel-dns-017.com"
```

Vercel requires the following ownership verification record. Please add this TXT value alongside any existing values at `_vercel.foo.ng`; do not replace other users' verification records.

| Type | DNS name | Value |
| --- | --- | --- |
| TXT | `_vercel.foo.ng` | `vc-domain-verify=nextoris.foo.ng,88a2ed3e8e68591f4baa` |

The custom domain has already been added to the Nextoris Vercel project and is awaiting DNS verification.
