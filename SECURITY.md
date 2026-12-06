# Security

If you find a security problem in this repository or on the site
(<https://arnurb.github.io/ASCIIForge/>), please report it privately through
GitHub: the repository's **Security** tab > **Report a vulnerability**.
Please do not open a public issue for it.

The site is static. Likes and play counts go to Supabase through three
rate-limited database functions; see [docs/ANALYTICS.md](docs/ANALYTICS.md)
for how that is locked down.
